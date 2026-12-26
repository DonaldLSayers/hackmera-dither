import {checksum,controls,validate,defaultLook,stock,cardId} from './model.js'
import {shotInfo} from './engine.js'
import {identifyJPEG,hash,writeCard,withCardLock,restoreNames,builds} from './kit.js'

const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength)
const text=b=>new TextDecoder().decode(b).split('\0')[0].trim()
const build=n=>({8:'v008',12:'v012'})[n]||null
export const sensor=v=>({v008:'SP140A',v012:'OV9732'})[v]
const bits=(mask,n)=>Array.from({length:n},(_,i)=>!!(mask&(1<<i)))
function checked(b,head,size){
 return b?.length===size&&text(b.slice(0,4))===head&&view(b).getUint32(4,true)===checksum(b.subarray(8))
}
function lookAt(b,offset,tail){
 const look=defaultLook(),v=view(b)
 Object.keys(controls).forEach((k,i)=>{
  const n=i<16?v.getInt8(offset+i):tail?v.getInt8(tail+i-16):0
  if(n<controls[k][1]||n>controls[k][2])throw Error('Invalid simulation setting on card.')
  look[k]=n
 })
 return look
}
const unpack=n=>n?'#'+[Math.round((n>>11)*255/31),Math.round((n>>5&63)*255/63),Math.round((n&31)*255/31)].map(x=>x.toString(16).padStart(2,'0')).join(''):null
export function decodeConfig(b,states=[]){
 const ext=checked(b,'HMF2',9504)
 if(!ext&&!checked(b,'HMF1',8864)||b[8]>16||b[9]>2||b[10]>2||b[11]>1||b[12]>1||!(b[14]&1)||b[19]&&!build(b[19]))throw Error('HACKMERA.DAT is incomplete or damaged. Settings were left unchanged.')
 const d=view(b),hash=d.getUint32(4,true)
 const latest=states.filter(x=>checked(x,'HMS1',28)&&view(x).getUint32(8,true)===hash&&x[20]<3&&x[21]<3&&x[22]<=1&&x[23]<=1&&x[25]<3&&x[26]<2&&view(x).getUint32(12,true)>0)
  .sort((a,b)=>view(b).getUint32(12,true)-view(a).getUint32(12,true))[0]
 const [start,flash,remember,raw,sounds]=latest?latest.slice(20,25):b.slice(9,14)
 const settings={start,flash,remember:!!remember,raw:!!raw,sounds:bits(sounds,5),stock:bits(d.getUint16(14,true),12),animation:!!b[16],detail:latest?latest[26]===1:b[17]===1,defer:!!b[20]}
 const films=Array.from({length:b[8]},(_,i)=>{
  const p=32+552*i,id=d.getUint32(p,true)
  if(id<0x80000000||b[p+23])throw Error('Invalid camera simulation.')
  return validate({id:'card_'+id.toString(16),name:text(b.slice(p+4,p+23)),look:lookAt(b,p+24,ext?8864+40*i:0),
   icon:Array.from({length:256},(_,j)=>unpack(d.getUint16(p+40+j*2,true)))})
 })
 return {hash,films,settings,target:build(b[19]),saved:!!latest,active:latest?view(latest).getUint32(16,true):d.getUint32(24,true),generation:b[21]}
}
export function decodeRecord(b,size){
 if(!checked(b,'HMR1',100)||view(b).getUint32(8,true)!==size||b[16]>27||b[17]>2||b[18]>1||b[19]>1||!build(b[97]))return null
 const meta={mode:b[16],flash:b[17],raw:!!b[18],width:b[19]?960:800,bars:b[96]<=3?b[96]:null,target:build(b[97])}
 meta.jpegMs=view(b).getUint16(98,true)*10||null
 if(meta.mode>=12){
  try{meta.look=lookAt(b,40,56)}catch{return null}
  meta.name=text(b.slice(20,39))
  if(!meta.name)return null
 }
 return meta
}
export const shotName=meta=>meta?.name||stock[meta?.mode]||'Not recorded'
const bytes=async(f,n)=>f?new Uint8Array(await f.slice(0,n).arrayBuffer()):null
const stem=f=>f.name.replace(/\.[^.]+$/,'').toUpperCase()
const byName=(a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true})
// The camera writes a restore rejection before its usual boot line. A shorter
// subsequent boot can also leave the tail of an older Ready line on the card.
export function startup(report){
 const boot=/^(?:restore: [^\r\n]+\r?\n)?Hackmera ([\w.-]+) (v008|v012) at /.exec(report)
 return {boot,ready:!!boot&&/\bReady\. Films \d+\./.test(report)&&!report.includes('Stock mode.')}
}
async function inspectRestore(updates,staged,target,config,files){
 const restore=updates.find(([name])=>Object.values(restoreNames).some(n=>n.toUpperCase()===name.toUpperCase()))
 if(!restore)return null
 const [name,file]=restore
 const version=Object.keys(restoreNames).find(v=>restoreNames[v].toUpperCase()===name.toUpperCase())
 const problem=(state,message)=>({name,state,message,version})
 if(updates.length!==1||staged)return problem('mixed','More than one update was found. Keep the camera off. Move all update files to your computer before preparing a fresh restore.')
 if((target&&version!==target)||(config&&version!==config.target))return problem('conflict','The Kodak restore file is for a different camera. Keep the camera off and check the sensor before trying again.')
 if(!file.size)return problem('empty','The Kodak restore file is empty (0 bytes). It cannot start a restore. Keep the camera off and remove the empty file before trying again.')
 if(file.size!==0x169000)return problem('incomplete','The Kodak restore file is incomplete. Keep the camera off. Move the file to your computer and make a fresh copy.')
 try{
  if(await hash(await file.arrayBuffer())!==builds[version])
   return problem('damaged','The Kodak restore file is damaged. Keep the camera off. Move the file to your computer and make a fresh copy.')
 }catch{return problem('unreadable','The Kodak restore file could not be read. Keep the camera off and check the card.')}
 if(files.get('HACK.BIN')?.size!==65536)return problem('module','The restore package is missing a complete HACK.BIN. Keep the camera off. Copy both files from the same matching ZIP.')
 return problem('present','Kodak '+version+' restore files are on this card. Only remove them if Upgrade reached 100% and the Kodak menu returned. If Upgrade never appeared, keep the files and check your camera version.')
}
export async function inspectCard(entries,dir=null,hasDCIM=false){
 const files=new Map(entries.map(([p,f])=>[p.toUpperCase(),f]))
 const read=(name,n)=>bytes(files.get(name),n+1)
 const mediaPaths=new Set()
 function media(re){
  const found=[]
  for(const [path,file] of files)if(re.test(path)){
   mediaPaths.add(path)
   found.push(file)
  }
  return found.sort(byName)
 }
 const photos=media(/^(?:DCIM\/(?:[^/]+\/)?)?[^/]+\.JPE?G$/)
 // Internal-memory copies may reuse a DCIM filename. Keep their paths in
 // backups without pairing them to a different shot's RAW or filter record.
 const copiedPhotos=media(/^SPIDCIM\/(?:[^/]+\/)?[^/]+\.JPE?G$/)
 const raw=media(/^(?:RAW\/)?(?:PICT\d{4}\.(?:BIN|RAW)|[^/]+\.(?:DNG|R10|RF16))$/)
 const videos=media(/^(?:(?:DCIM|SPIDCIM|VIDEO)\/)?(?:[^/]+\/)?[^/]+\.(?:AVI|MOV|MP4)$/)
 // Installation saves only the media. Update backups also keep the
 // separate filter records used to label JPEGs in the gallery.
 const mediaFiles=entries.filter(([path])=>mediaPaths.has(path.toUpperCase()))
 const backup=entries.filter(([path])=>mediaPaths.has(path.toUpperCase())||/^HMETA\/[^/]+\.HMR$/i.test(path))
 const report=files.has('HACKLOG.TXT')?text(await read('HACKLOG.TXT',4096)):''
 const {boot:log,ready}=startup(report)
 let config=null,configData=null,warning=''
 if(files.has('HACKMERA.DAT')){
  try{
   configData=await read('HACKMERA.DAT',9504)
   config=decodeConfig(configData,await Promise.all([0,1].map(i=>read('HMST'+i+'.DAT',28))))
  }
  catch(e){warning=e.message}
 }
 const target=log?.[2]||config?.target||null
 const updates=entries.filter(([name])=>/^JH_[^/]*$/i.test(name))
 const pending=updates.length>0
 const staged=files.has('HMXFER.DAT')
 const restore=await inspectRestore(updates,staged,target,config,files)
 if(log&&config?.target&&log[2]!==config.target)warning='The boot log and the card target disagree. Check which camera this card belongs to.'
 if(!photos.length&&!copiedPhotos.length&&!raw.length&&!videos.length&&!log&&!files.has('HACKMERA.DAT')&&!files.has('HACK.BIN')&&!hasDCIM&&!restore)throw Error('Choose the top folder of the Charmera card, or its RAW folder.')
 if(staged&&!warning)warning='HMXFER.DAT belongs to an older installer or a restore. For a fresh install, move it off the card and download a new installer ZIP. For Kodak software, open Restore.'
 if(files.has('BACKUP.JSON'))warning='This is a backup folder. You can view the photos here. Choose the camera drive to sync or update.'
 const installed=!!(ready&&config&&files.get('HACK.BIN')?.size===65536&&!warning)
 const moduleHash=installed?await hash(await files.get('HACK.BIN').arrayBuffer()):null
 const applied=/^Applied config ([a-f0-9]{8})\.$/im.exec(report)
 const settingsApplied=applied&&config?parseInt(applied[1],16)===config.hash:null
 const link=files.has('HMLINK.ID')?text(await read('HMLINK.ID',64)):null
 const systemFiles=entries.filter(([path])=>/^(?:HACK\.BIN|HACKMERA\.DAT|HMINTRO\.DAT|HMST[01]\.DAT|HACKLOG\.TXT)$/i.test(path))
 const modified=!!(log||files.has('HACK.BIN')||files.has('HACKMERA.DAT')||pending||staged)
 if(restore&&!files.has('BACKUP.JSON'))warning=restore.message
 if(pending&&!installed&&!warning)warning='There’s already an update on this card. Don’t combine installers. Only start the camera if you intended to install that update and the copy finished.'
 if(modified&&!installed&&!warning)warning='Camera files are present, but a successful Hackmera startup could not be verified.'
 if(config){
  if(target==='v012')config.settings.raw=config.settings.detail=false
  const deferred=/Deferred power sound ([01])/.exec(report)
  if(deferred)config.settings.defer=deferred[1]==='1'
 }
 // After a restore the most recent JPEG can still be a Hackmera capture.
 // Skip pictures with a companion record or RAW file. If older pictures
 // precede the marked shots, prefer one from the start of that sequence.
 const jpgs=new Map(photos.map(f=>[stem(f),f])),dngs=new Map(raw.map(f=>[stem(f),f]))
 const candidates=modified?[]:photos.filter(f=>!files.has('HMETA/'+stem(f)+'.HMR')&&!dngs.has(stem(f)))
 if(candidates.length<photos.length)candidates.reverse()
 const sample=candidates.find(f=>/^PICT\d{4}\.jpe?g$/i.test(f.name))||candidates[0]||null
 let family=null
 if(sample)try{family=await identifyJPEG(await bytes(sample,1424))}
 catch{warning='The selected JPEG could not be read. Try a different original camera file.'}
 const cache=new Map()
 async function metadata(f){
  if(cache.has(f))return cache.get(f)
  const id=stem(f),jpg=jpgs.get(id),dng=dngs.get(id)
  const rec=jpg&&decodeRecord(await read('HMETA/'+id+'.HMR',100),jpg.size)
  const info=dng&&shotInfo(await bytes(dng,4096))
  const pair=jpg&&dng&&rec?.raw!==false&&(!rec||!info||rec.mode===info.mode&&rec.name===info.name)
  const shot=f===jpg?rec||(pair?info:null):info
  const result={shot,paired:pair?(f===jpg?dng:jpg):null,source:f===jpg&&rec?'Camera record':shot?'DNG':'',label:shotName(shot)}
  cache.set(f,result)
  return result
 }
 let battery=null
 for(const f of photos.filter(f=>files.has('HMETA/'+stem(f)+'.HMR')).slice(0,5)){
  const {shot}=await metadata(f)
  if(shot?.bars!=null){battery={bars:shot.bars,file:f.name};break}
 }
 // Prefer the geometry of the card actually mounted at boot over an old
 // capacity estimate that may have travelled with a backup.
 const disk=ready&&/^Volume ([1-9]\d{0,8}) clusters of ([1-9]\d{2,4}) bytes\.$/m.exec(report)
 const clusters=disk?Number(disk[1]):0,unit=disk?Number(disk[2]):0
 let volume=clusters>0&&clusters<=0x0ffffff5&&unit>=512&&unit<=65536&&!(unit&(unit-1))?
  {capacity:clusters*unit,cluster:unit}:null
 if(!volume)try{
  const {capacity,cluster}=JSON.parse(text(await read('HMVOL.TXT',200)))
  if(Number.isSafeInteger(capacity)&&capacity>0&&capacity<2**44&&[512,1024,2048,4096,8192,16384,32768,65536].includes(cluster))volume={capacity,cluster}
 }catch{}
 return {dir,hasDCIM,isBackup:files.has('BACKUP.JSON'),photos,copiedPhotos,raw,videos,mediaFiles,backup,config,configData,warning,pending,staged,restore,installed,modified,target,version:log?.[1],sample,family,metadata,battery,volume,
  sizes:entries.map(([,f])=>f.size),report,bootTime:files.get('HACKLOG.TXT')?.lastModified,link,moduleHash,settingsApplied,updates,systemFiles}
}
// A removal edits only the existing card layout. Never merge browser drafts,
// introduce a new module, or change the configuration format in this path.
export function withoutSimulations(card,remove){
 if(!card.installed||card.pending||!card.configData||!remove.size)throw Error('Connect a verified Hackmera card with no pending update.')
 const {config,configData:src}=card
 const ids=config.films.map(f=>cardId(f.id))
 if(new Set(ids).size!==ids.length||[...remove].some(id=>!ids.includes(id)))throw Error('The simulation list changed. Reconnect the card.')
 const data=new Uint8Array(src.length),d=view(data)
 data.set(src.subarray(0,32))
 // A changed file invalidates older HMST preference records. Carry the
 // newest saved values forward before recalculating the configuration hash.
 const s=config.settings
 data.set([ids.length-remove.size,s.start,s.flash,+s.remember,+s.raw,s.sounds.reduce((m,v,i)=>m|(+v<<i),0)],8)
 data[17]=+s.detail
 data[21]=(config.generation+1)&255
 d.setUint32(24,remove.has(config.active)?0:config.active,true)
 let out=0
 for(const [i,id] of ids.entries()){
  if(remove.has(id))continue
  const at=32+i*552
  data.set(src.subarray(at,at+552),32+out*552)
  if(src.length===9504)data.set(src.subarray(8864+i*40,8864+(i+1)*40),8864+out*40)
  out++
 }
 d.setUint32(4,checksum(data.subarray(8)),true)
 decodeConfig(data)
 return data
}
export function space(card,raw){
 if(!card.volume)return null
 const {capacity,cluster}=card.volume,round=n=>Math.ceil(n/cluster)*cluster
 const free=Math.max(0,capacity-card.sizes.reduce((a,n)=>a+round(n),0)-5*cluster)
 const recent=card.photos.slice(0,20)
 const mean=recent.length?recent.reduce((a,f)=>a+round(f.size),0)/recent.length:0
 return {free,shots:mean?Math.floor(free/(mean+cluster+(raw?round(1845000):0))):null}
}
export async function readDirectory(dir){
 const found=[]
 let hasDCIM=false
 async function scan(d,prefix=''){
  for await(const [name,h] of d.entries()){
   const path=prefix+name
   if(h.kind==='directory'&&path.toUpperCase()==='DCIM')hasDCIM=true
   if(h.kind==='file')found.push([path,h])
   else if(/^(?:RAW|HMETA|VIDEO|(?:DCIM|SPIDCIM)(?:\/[^/]+)?)$/i.test(path))await scan(h,path+'/')
  }
 }
 await scan(dir)
 const files=[]
 for(let i=0;i<found.length;i+=24)files.push(...await Promise.all(found.slice(i,i+24).map(async([path,h])=>[path,await h.getFile()])))
 return inspectCard(files,dir,hasDCIM)
}
export function sameCard(a,b){
 return !!(a.installed&&b.installed&&a.link===b.link&&a.target===b.target&&a.moduleHash===b.moduleHash&&
  a.report===b.report&&a.config.hash===b.config.hash&&a.config.active===b.config.active&&
  JSON.stringify(a.config.settings)===JSON.stringify(b.config.settings))
}
// A factory camera has no persistent ID. Compare the files seen by the user
// before making changes, even when a different drive reuses the same path.
export function fileList(entries){
 return JSON.stringify(entries.map(([path,f])=>[path.toLowerCase(),f.size,f.lastModified]).sort())
}
// Ignore the counter and checksum, but compare the settings in use too.
// A newer HMST file can override the defaults stored in HACKMERA.DAT.
function unchanged(fresh,data){
 if(data.length!==fresh.configData.length||
    !data.every((v,i)=>i===21||(i>=4&&i<8)||fresh.configData[i]===v))return false
 const requested=decodeConfig(data)
 return requested.active===fresh.config.active&&
  JSON.stringify(requested.settings)===JSON.stringify(fresh.config.settings)
}
// After replacing a file, a damaged FAT volume can switch to read-only while
// cached reads still return exactly what Chrome wrote. Open a second writer
// and abort its temporary file without replacing the user's settings.
async function checkWritable(dir){
 const handle=await dir.getFileHandle('HACKMERA.DAT')
 const probe=await handle.createWritable()
 await probe.abort()
}
// Settings and software have separate write paths. Recheck the reviewed
// snapshot under a single browser-wide lock just before changing anything.
export async function writeSettings(card,files,active){
 if(!card.dir||card.pending||Object.keys(files).some(n=>!['HMINTRO.DAT','HACKMERA.DAT'].includes(n)))throw Error('Choose an installed camera with no pending update.')
 if(await card.dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Card write access was not granted.')
 return withCardLock(async()=>{
  const fresh=await readDirectory(card.dir)
  if(!sameCard(card,fresh)||fresh.pending)throw Error('The card changed. Refresh and review the settings again.')
  if(!active())throw Error('Sync cancelled. Review the connected camera before trying again.')
  const data=files['HACKMERA.DAT']
  if(!files['HMINTRO.DAT']&&unchanged(fresh,data))return fresh
  let result
  try{
   await writeCard(card.dir,files,card.target,true)
   await checkWritable(card.dir)
   result=await readDirectory(card.dir)
  }catch(e){
   if(e.name==='NotAllowedError')throw Error('Chrome lost write access. Reconnect the camera and allow editing before trying again.')
   throw Error('Sync could not be verified. Keep the camera connected. Check the drive for errors or read-only access before retrying.')
  }
  if(!result.installed||result.pending||result.link!==card.link||result.moduleHash!==card.moduleHash||!active())
   throw Error('The connected card changed. Refresh to check the copy.')
  if(result.configData.length!==data.length||!data.every((v,i)=>result.configData[i]===v)||!unchanged(result,data))
   throw Error('The camera drive did not keep the requested settings. Check the card before retrying.')
  return result
 })
}
// Chromium blocks direct directory handles under /run, including common
// Linux removable-drive mounts and the desktop file portal. A standard
// user-selected folder supplies a read-only snapshot with no write grant.
export function preferFileInput(){
 return /^Linux/i.test(navigator.userAgentData?.platform||navigator.platform)
}
export async function chooseCard(forceInput=preferFileInput()){
 if(!forceInput){
  const dir=await window.showDirectoryPicker({mode:'read',id:'hackmera-drive',...(preferFileInput()?{startIn:'pictures'}:{})})
  return readDirectory(dir)
 }
 return inspectCard(await folderFiles())
}
export async function verificationFolder(){
 const entries=await folderFiles()
 const files=new Map(entries.map(([name,f])=>[name.toUpperCase(),f]))
 if(files.size!==entries.length)throw Error('Two files have the same name. Check the card and retry.')
 return {
  entries,keys:()=>files.keys(),
  async getDirectoryHandle(name){
   if(!entries.some(([path])=>path.toUpperCase().startsWith(name+'/')))throw Error('Missing folder.')
  },
  async getFileHandle(name){
   const f=files.get(name.toUpperCase())
   if(!f)throw Error('Missing '+name+'.')
   return {getFile:async()=>f}
  }
 }
}
export function folderFiles(){
 const input=document.createElement('input')
 if(!('webkitdirectory' in input))throw Error('Folder access is unavailable. Use Choose RAW file to select a single DNG.')
 input.type='file';input.multiple=true;input.webkitdirectory=true
 return new Promise((resolve,reject)=>{
  input.oncancel=()=>reject(new DOMException('Cancelled','AbortError'))
  input.onchange=()=>{
   const entries=Array.from(input.files,f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f])
   resolve(entries)
  }
  input.click()
 })
}
