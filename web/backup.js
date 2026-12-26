import {makeZip,predictLength} from 'client-zip'
import {chooseCard} from './card.js'
import {$,el,button,icon,download} from './ui.js'

const count=(n,label)=>n+' '+label+(n===1?'':'s')
const size=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':Math.ceil(n/1000)+' KB'
const total=card=>card.mediaFiles.reduce((n,[,file])=>n+file.size,0)
export const backupLabel='Back up photos and videos'
const photoCount=card=>(card?.photos.length||0)+(card?.copiedPhotos?.length||0)
const hasMedia=card=>!!(photoCount(card)||card?.raw.length||card?.videos.length)
const filename=()=>'Charmera-photos-'+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')+'.zip'
export const mediaSummary=card=>[count(photoCount(card),'photo'),card.raw.length&&card.raw.length+' RAW',card.videos.length&&count(card.videos.length,'video'),size(total(card))].filter(Boolean).join(' · ')

// Use the browser's regular Downloads flow for small cards. Stream large
// videos and collections to a save handle when available. ZIP64 avoids the
// 4 GiB limit and the byte count catches a short read before we finish.
export async function saveMedia(card,signal,progress){
 if(!hasMedia(card))throw Error('No photos or videos found. Choose the camera drive containing DCIM.')
 const name=filename()
 const seen=new Set()
 const entries=card.mediaFiles.map(([path,input])=>{
  if(/[\\:\0]/.test(path)||path.split('/').some(part=>!part||part==='..'||part==='.')||seen.has(path.toUpperCase()))
   throw Error('A filename is unsafe or duplicated. Copy the photo folders using your file manager.')
  seen.add(path.toUpperCase())
  return {name:path,input}
 })
 const length=Number(predictLength(entries))
 const file=length>128*1024*1024&&window.showSaveFilePicker?await window.showSaveFilePicker({
  suggestedName:name,startIn:'downloads',types:[{description:'Photo and video backup',accept:{'application/zip':['.zip']}}]
 }):null
 signal.throwIfAborted()
 if(file&&(!/\.zip$/i.test(file.name)||await card.dir?.resolve?.(file)))throw Error('Choose a ZIP file on your computer, outside the camera drive.')
 let written=0,last=-1
 const stream=makeZip(entries).pipeThrough(new TransformStream({
  transform(chunk,controller){
   written+=chunk.byteLength
   const percent=Math.floor(100*written/length)
   if(percent!==last){last=percent;progress(percent)}
   controller.enqueue(chunk)
  },
  flush(){if(written!==length)throw Error('The backup is incomplete. Reconnect the camera and try again.')}
 }),{signal})
 if(file){
  await stream.pipeTo(await file.createWritable(),{signal})
  if((await file.getFile()).size!==length)throw Error('The saved ZIP is incomplete. Retry the backup.')
  return 'Saved '+file.name+'. Open it and check your files before continuing.'
 }
 const blob=await new Response(stream,{headers:{'Content-Type':'application/zip'}}).blob()
 signal.throwIfAborted()
 download(blob,name)
 return 'Look in Downloads for '+name+'. Open it and check your files before continuing.'
}

export function mediaBackup(id,changed){
 const panel=$(id),heading=el('strong'),help=el('p'),bar=el('progress',{max:100,hidden:true,ariaLabel:'Photo and video backup'}),status=el('output',{hidden:true})
 const save=button(backupLabel,start,'Download')
 panel.replaceChildren(heading,help,save,bar,status)
 let card=null,job=null
 function load(next){
  job?.abort()
  job=null
  card=next
  bar.hidden=status.hidden=true
  save.replaceChildren(icon('Download'),backupLabel)
  save.disabled=false
  const files=hasMedia(next)
  heading.textContent=files?mediaSummary(next):'Back up your photos and videos'
  help.textContent=files?'Copy any photos still in the camera’s internal memory separately.':
   (next?'No photos or videos are visible here. ':'')+'Choose the camera drive to save its photos and videos in one ZIP on your computer.'
  changed()
 }
 async function start(){
  if(job){job.abort();return}
  const controller=job=new AbortController()
  const {signal}=controller
  const report=(msg,kind='')=>{status.textContent=msg;status.className=kind;status.hidden=!msg}
  changed()
  try{
   report('')
   const source=hasMedia(card)?card:await chooseCard(true)
   signal.throwIfAborted()
   bar.value=0;bar.hidden=false
   save.textContent='Cancel backup'
   report('Keep the camera connected while we copy your files.')
   const message=await saveMedia(source,signal,n=>bar.value=n)
   if(job===controller)report(message,'success')
  }catch(e){
   if(job!==controller)return
   if(e.name==='AbortError'||signal.aborted)report('Backup cancelled. Your originals are unchanged.')
   else report(e.name==='Error'?e.message:'Couldn’t finish the backup. Check free space and reconnect the camera before trying again.','caution')
  }finally{
   if(job===controller){
    job=null;bar.hidden=true
    save.replaceChildren(icon('Download'),backupLabel)
    changed()
   }
  }
 }
 return {load,get active(){return !!job},set disabled(value){save.disabled=value}}
}
