/* Each update is built locally from the selected, exact reference image.
   No vendor firmware or photo data is embedded in the site. */
import {encodeConfig,soundSlots} from './model.js'
export const builds={
 v006:'bffddd53d01a42725d63aa08dff5585433604a680a85520b23f3e176ae80f745',
 v008:'5b352e46f1f52175cb4da2278be8db32ecc36be4943424d58cfd8e2cc9c4386f',
 v012:'5c08c0e1ac6a6c458c7d071e39dbc667867310f6c9611f91919ae2ab8fc12a6f'
}
// Separate fingerprints keep a stale, damaged or cross-build manifest from
// silently producing a different program in the factory update slot.
const loaderHashes={
 v008:'e7fc1eaa9dd1c6a9b44d4f17b9a89545b2fb381715ffc3f9ceb53e733d411810',
 v012:'438a4309759a0d0c2f8020d5fdd7bb9a8f98c614a7b2e9c98fa7cf6ce78c9357'
}
export async function compatibleLoader(target,hex){
 if(!/^[a-f0-9]{344}$/.test(hex))return false
 const bytes=Uint8Array.from(hex.match(/../g),b=>parseInt(b,16))
 return await hash(bytes)===loaderHashes[target]
}
export const restoreNames={v008:'JH_5408202505201029_0852C329.bin',v012:'JH_5408202505201029_0852E193.bin'}
const end=0x169000, original='202505201029', update='202612250101'
export const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
export async function classify(raw){
 if(![end,2097152].includes(raw.length))throw Error('Select an original restore image or a complete chip backup.')
 const digest=await hash(raw.subarray(0,end))
 const version=Object.keys(builds).find(v=>builds[v]===digest)
 if(!version)throw Error('Unrecognised firmware. No installation file was created.')
 if(raw.subarray(end,0x170000).some(b=>b!==255))throw Error('This backup has data outside the expected program area.')
 return version
}
export async function identifyJPEG(bytes){
 if(bytes.length<1424)return null
 const h=new Uint8Array(bytes.subarray(0,1424))
 for(const offset of [0x36c,0x50a,0x51e])h.fill(0,offset,offset+19)
 return (await hash(h))==='74e45dbc8ad30761dc0d7eeaf72a8ecf544df0eb9cf1c36f629f5d60228ca518'?'early':null
}
const ascii=s=>new TextEncoder().encode(s)
function updateFile(data,stamp){
 if(data.length!==end)throw Error('Unexpected image size.')
 data.set(ascii(stamp),0x218d0)
 const sum=data.reduce((s,n)=>(s+n)>>>0,0).toString(16).toUpperCase().padStart(8,'0')
 return {['JH_5408'+stamp+'_'+sum+'.bin']:data}
}
function validBundle(files){
 const names=Object.keys(files)
 if(names.some(k=>!/^HACK\.BIN$|^HACKMERA\.DAT$|^JH_5408\d{12}_[A-F0-9]{8}\.bin$/.test(k)) || names.filter(k=>/^JH_/.test(k)).length>1)
  throw Error('Invalid card bundle.')
}
async function checkModule(target,manifest,module){
 if(!['v008','v012'].includes(target))throw Error('No matching camera module for this build.')
 if(module.length!==65536||await hash(module)!==manifest[target].sha256)throw Error('The camera module failed its integrity check.')
}
async function factoryFiles(target,base,module){
 if(await classify(base)!==target)throw Error('The firmware and module must match.')
 const restore={...updateFile(new Uint8Array(base.subarray(0,end)),original),'HACK.BIN':module}
 validBundle(restore)
 return restore
}
// Restore is independent of the installer, editor and sound
// choices. Put the matching module first and the bootable image last.
export async function packRestore({base,target,manifest,module}){
 await checkModule(target,manifest,module)
 const originalFiles=await factoryFiles(target,base,module)
 const name=Object.keys(originalFiles).find(n=>n.startsWith('JH_'))
 if(name!==restoreNames[target]||await hash(originalFiles[name])!==builds[target])throw Error('This camera cannot use the selected Kodak file.')
 return {name,files:{'HACK.BIN':module,[name]:originalFiles[name]}}
}
export async function pack({base,target,manifest,module,films,settings,assets={}}){
 if(settings.raw&&target!=='v008')throw Error('RAW capture currently requires v008. Turn off RAW before using v012.')
 await checkModule(target,manifest,module)
 const files={'HACK.BIN':module,'HACKMERA.DAT':encodeConfig(films,{...settings,target})}
 if(!base)return {files}
 const restore=await factoryFiles(target,base,module)
 const image=new Uint8Array(base.subarray(0,end))
 const loader=Uint8Array.from(manifest[target].loader.match(/../g),b=>parseInt(b,16))
 if(loader.length!==172||await hash(loader)!==loaderHashes[target])throw Error('This loader does not match the selected firmware. Reload the page before trying again.')
 image.set(loader,0x21824)
 // The updater erases the preferences sector. On the first boot Kodak loads
 // defaults, then zeroes the separate, still-running clock before mounting
 // the card. Skip only that call (BL 0x2ef10). Keep the Date & Time setter.
 const program=new DataView(image.buffer),clockReset=0x200+0x1f8e8
 if(program.getUint32(clockReset,true)!==0xeb003d88)throw Error('Unexpected camera clock instructions. No installer was created.')
 program.setUint32(clockReset,0xe1a00000,true) // ARM NOP (MOV r0, r0)
 // If selected, acknowledge the early call and play the sound after loading SD settings instead.
 if(settings.defer || !settings.sounds[0])program.setUint32(0x61bc+512,0xe3a00001,true)
 function replace(bytes,at,size){
  if(!bytes||!bytes.length||bytes.length>size)throw Error('Replacement resource exceeds its slot.')
  image.fill(0,at,at+size);image.set(bytes,at)
 }
 soundSlots.forEach(([,at,size,rate,bits],i)=>{
  const audio=assets[i]
  if(!audio)return
  const dv=new DataView(audio.buffer,audio.byteOffset,audio.byteLength)
  if(audio.length<=44||dv.getUint32(0)!==0x52494646||dv.getUint32(4,true)!==audio.length-8||
     dv.getUint32(8)!==0x57415645||dv.getUint16(20,true)!==1||dv.getUint16(22,true)!==1||
     dv.getUint32(24,true)!==rate||dv.getUint16(34,true)!==bits||dv.getUint32(40,true)!==audio.length-44)
   throw Error('Invalid replacement sound.')
  replace(audio,at,size)
 })
 const install={...files,...updateFile(image,update)}
 validBundle(install)
 return {files,install,restore}
}
// Only an intact Hackmera installer for this sensor may be tidied up. Never
// match a factory restore, another installer or an arbitrary JH_ file by prefix.
export async function completedInstaller(card){
 if(!card.installed||card.target!==card.config?.target||card.settingsApplied===false||card.staged||card.updates.length!==1)return null
 const [name,file]=card.updates[0]
 if(file.size!==end)return null
 return installerName(card.target,name,new Uint8Array(await file.arrayBuffer()))
}
export async function installerName(target,name,b){
 if(!/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/.test(name)||b.length!==end||name.slice(7,19)!==update)return null
 if(await hash(b.subarray(0x21824,0x218d0))!==loaderHashes[target])return null
 if(new TextDecoder().decode(b.subarray(0x218d0,0x218dc))!==update)return null
 if(b.reduce((sum,n)=>sum+n,0)!==parseInt(name.slice(-12,-4),16))return null
 return name
}
export function withCardLock(work){
 return navigator.locks.request('hackmera-card',{ifAvailable:true},lock=>{
  if(!lock)throw Error('Another card transfer is running. Wait for it to finish.')
  return work()
 })
}
export async function writeCard(dir,files,expected,existing=false){
 validBundle(files)
 const report=await readText(dir,'HACKLOG.TXT')
 if(!report?.startsWith('Hackmera ')||!report.includes(' '+expected+' '))throw Error('Open the root of a card with a matching Hackmera log. For a first install, use the install package.')
 for await(const name of dir.keys())if(/^jh_|^hmxfer\.dat$/i.test(name))throw Error('There is already an update on this card. Remove it before syncing.')
 if(Object.keys(files).some(n=>/^jh_/i.test(n)))throw Error('Use the separate first-install procedure.')
 for(const [name,bytes] of Object.entries(files))await writeChecked(dir,name,bytes,name!=='HACKMERA.DAT'||!existing)
}
export async function writeChecked(dir,name,bytes,create=false){
 const file=await dir.getFileHandle(name,{create})
 const stream=await file.createWritable()
 try{await stream.write(bytes);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
 const copy=await file.getFile()
 if(copy.size!==bytes.length||await hash(await copy.arrayBuffer())!==await hash(bytes))throw Error('Read-back failed for '+name+'. Do not restart. Re-copy with a card reader.')
}
export async function readText(d,n){
 try{return await (await (await d.getFileHandle(n)).getFile()).slice(0,4096).text()}catch(e){if(e.name==='NotFoundError')return null;throw e}
}
export async function latest(dir,raw){
 const folder=await dir.getDirectoryHandle(raw?'RAW':'DCIM')
 const choices=[]
 for await(const [name,handle] of folder.entries()){
  if(handle.kind!=='file'||!(raw?/^PICT\d{4}\.(DNG|R10|BIN)$/i:/^PICT\d{4}\.jpe?g$/i).test(name))continue
  choices.push([name,handle])
 }
 choices.sort(([a],[b])=>b.localeCompare(a))
 if(!choices.length)throw Error(raw?'No Charmera RAW files on this card.':'No original JPEGs on this card.')
 return choices[0][1].getFile()
}
export function makeWav(samples,index){
 const [,,limit,rate,bits]=soundSlots[index]
 const step=bits/8,len=Math.min(samples.length,(limit-44)/step)
 if(!len)throw Error('Empty sound.')
 const b=new Uint8Array(44+len*step),v=new DataView(b.buffer)
 b.set(ascii('RIFF'));v.setUint32(4,b.length-8,true)
 b.set(ascii('WAVEfmt '),8);v.setUint32(16,16,true)
 v.setUint16(20,1,true);v.setUint16(22,1,true)
 v.setUint32(24,rate,true);v.setUint32(28,rate*step,true)
 v.setUint16(32,step,true);v.setUint16(34,bits,true)
 b.set(ascii('data'),36);v.setUint32(40,len*step,true)
 for(let i=0;i<len;i++){
  const t=Math.max(-1,Math.min(1,samples[i]))*Math.min(1,(len-1-i)/32)
  if(step===1)b[44+i]=Math.round(128+t*127)
  else v.setInt16(44+2*i,t*32767,true)
 }
 return b
}

export async function checkDestination(dir,expected){
 const names=[]
 for await(const n of dir.keys())names.push(n.toUpperCase())
 const updates=names.filter(k=>k.startsWith('JH_'))
 if(names.includes('HMXFER.DAT')||updates.some(k=>k!==expected?.toUpperCase())||updates.length>1)
  throw Error('Move other update files off the card first. Check for files starting with JH_ or named HMXFER.DAT.')
 if(expected&&!updates.length)throw Error('The update file is missing. Check the files beside DCIM.')
 await dir.getDirectoryHandle('DCIM').catch(()=>{throw Error('Select the camera drive one level above DCIM. Keep at least one photo in DCIM so Chrome can see it.')})
 return names
}
export async function compareFiles(dir,files){
 for(const [name,b] of files){
  const file=await (await dir.getFileHandle(name)).getFile()
  if(file.size!==b.length||await hash(await file.arrayBuffer())!==await hash(b))throw Error('Copy mismatch in '+name+'.')
 }
}
