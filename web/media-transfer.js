import {hash,readText,withCardLock} from './kit.js'
import {fresh,assertLinked,cardKey,chunkSize,copyAndVerify,grant} from './maintenance.js'

// Keep the camera's original numbering. A collision with even one companion
// file makes the entire shot unavailable, including its RAW and filter record.
const photo=/^DCIM\/(PICT\d{4})\.jpe?g$/i
const companion=/^(?:RAW\/(PICT\d{4})\.(?:DNG|R10|RF16|RAW|BIN)|HMETA\/(PICT\d{4})\.HMR)$/i
const video=/^(?:VIDEO|DCIM)\/((?:VID|MOV|PICT)\d{4})\.(?:avi|mov|mp4)$/i
function shot(path){
 const m=photo.exec(path)||companion.exec(path)||video.exec(path)
 return m&&(m[1]||m[2]).toUpperCase()
}
export function missingMedia(card,receipt){
 const used=new Set(card.backup.map(([path])=>shot(path)))
 const groups=new Map(),seen=new Set()
 let skipped=0
 for(const [path,size] of receipt.files){
  const key=shot(path)
  if(!key)continue
  if(!Number.isSafeInteger(size)||size<=0||seen.has(path.toUpperCase()))throw Error('Invalid or duplicate media entry in the backup.')
  seen.add(path.toUpperCase())
  if(!groups.has(key))groups.set(key,{key,parts:[],bytes:0})
  const group=groups.get(key)
  if(!companion.test(path)){
   if(group.name)throw Error('Two backup files share the same camera number.')
   group.name=path.split('/')[1]
  }
  group.parts.push([path,size])
  group.bytes+=size
 }
 const shots=[]
 for(const group of groups.values()){
  if(!group.name)continue
  if(used.has(group.key))skipped++
  else shots.push(group)
 }
 return {skipped,shots}
}
export async function planMedia(card,folder){
 assertLinked(card)
 if(card.pending||await card.dir.resolve(folder)!==null)throw Error('Choose a dated Hackmera backup on your computer.')
 let file
 try{file=await (await folder.getFileHandle('backup.json')).getFile()}
 catch{throw Error('Open a dated backup folder containing backup.json. Incomplete backups cannot be copied back.')}
 if(file.size>32*1024*1024)throw Error('This backup record is too large to check.')
 const receipt=JSON.parse(await file.text())
 if(!receipt?.chunks||!Array.isArray(receipt.files))throw Error('This backup has no file verification records. Keep it for manual recovery.')
 if(receipt.source!==await cardKey(card)||receipt.target!==card.target)throw Error('This backup belongs to a different camera card.')
 return {folder,receipt,...missingMedia(card,receipt)}
}
// File names come from a local receipt. Only known camera media paths can
// reach the writer. Never copy software, preferences or executable updates.
export async function returnMedia(original,plan,keys,progress){
 assertLinked(original)
 if(!await grant(original.dir,true))throw Error('Allow camera access to copy your photos back.')
 return withCardLock(async()=>{
  const card=await fresh(original)
  const {folder,receipt}=plan
  if(card.pending||receipt.source!==await cardKey(card)||receipt.target!==card.target)throw Error('Check the camera before copying.')
  const chosen=missingMedia(card,receipt).shots.filter(g=>keys.has(g.key))
  if(!chosen.length||chosen.length!==keys.size)throw Error('The camera contents changed. Check the selection again.')
  const total=chosen.reduce((n,g)=>n+g.bytes,0)*3
  let done=0,last=-1
  const advance=n=>{
   done+=n
   const percent=Math.floor(done/total*100)
   if(last!==percent){last=percent;progress(percent)}
  }
  const sources=[]
  for(const [path,size] of chosen.flatMap(g=>g.parts)){
   const [sub,name]=path.split('/')
   const dir=await folder.getDirectoryHandle(sub)
   const file=await (await dir.getFileHandle(name)).getFile()
   const chunks=receipt.chunks[path]
   if(file.size!==size||!Array.isArray(chunks)||chunks.length!==Math.ceil(size/chunkSize))throw Error('Incomplete file in backup. No photos copied.')
   for(let i=0;i<chunks.length;i++){
    const data=await file.slice(i*chunkSize,(i+1)*chunkSize).arrayBuffer()
    if(await hash(data)!==chunks[i])throw Error(name+' has changed since backup. No photos copied.')
    advance(data.byteLength)
   }
   sources.push([path,file])
  }
  const before=await fresh(card)
  if(before.pending||missingMedia(before,receipt).shots.filter(g=>keys.has(g.key)).length!==keys.size)
   throw Error('A camera file changed during verification. No photos copied.')
  for(const [path,file] of sources){
   if(await readText(card.dir,'HMLINK.ID')!==card.link)throw Error('Camera connection changed. Copy stopped.')
   await copyAndVerify(card.dir,path,file,advance)
  }
  return fresh(card)
 })
}
