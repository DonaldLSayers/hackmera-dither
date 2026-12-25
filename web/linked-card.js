import {readDirectory} from './card.js'
import {readText} from './kit.js'

// Store just a browser-granted directory handle and the expected sensor build.
// Nothing is enumerated until the camera's own startup record matches again.
async function saved(operation,value){
 const db=await new Promise((ok,fail)=>{
  const request=indexedDB.open('hackmera.connections',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('devices')
  request.onsuccess=()=>ok(request.result)
  request.onerror=()=>fail(request.error)
 })
 try{
  return await new Promise((ok,fail)=>{
   const tx=db.transaction('devices',operation==='get'?'readonly':'readwrite')
   const devices=tx.objectStore('devices')
   const result=operation==='put'?devices.put(value,'last'):devices[operation]('last')
   tx.oncomplete=()=>ok(result.result)
   tx.onabort=()=>fail(tx.error)
  })
 }finally{db.close()}
}
export function linkedCard(current,connected,lost,render,canOpen){
 let savedCard=null,running=false,seq=0,misses=0,blocked=false
 const available=!!window.showDirectoryPicker&&!!window.indexedDB
 async function remember(card){
  if(!available||!card?.installed||card.pending||!card.dir||card.dir.remote)return
  const value={dir:card.dir,target:card.target}
  await saved('put',value)
  savedCard=value;seq++;misses=0;blocked=false
  render()
 }
 async function forget(){
  seq++;misses=0;blocked=false
  if(savedCard)await saved('delete')
  savedCard=null
  render()
 }
 async function check(gesture=false){
  if(!savedCard||running||document.hidden)return
  const {dir,target}=savedCard,initial=current(),id=seq
  if(initial?dir!==initial.dir:!canOpen())return
  running=true
  try{
   if(await dir.queryPermission({mode:'read'})!=='granted'){
    if(!gesture||await dir.requestPermission({mode:'read'})!=='granted'){
     if(!blocked){blocked=true;render()}
     if(initial&&id===seq&&initial===current())lost()
     return
    }
   }
   if(blocked){blocked=false;render()}
   const report=await readText(dir,'HACKLOG.TXT')
   if(!report?.startsWith('Hackmera ')||!report.includes(' '+target+' at ')||!report.includes('Ready. Films '))throw Error('Waiting for this Hackmera card.')
   if(initial){misses=0;return}
   const card=await readDirectory(dir)
   if(!card.installed||card.target!==target||card.pending)throw Error('Waiting for the matching installation.')
   if(!current()&&id===seq){misses=0;connected(card)}
  }catch(e){
   if(initial&&initial===current()&&id===seq&&++misses>=2)lost()
   if(gesture)throw Error('Reconnect the saved card or choose the camera drive again.')
  }finally{running=false}
 }
 if(available){
  saved('get').then(value=>{
   if(value&&!seq){savedCard=value;render();check()}
  }).catch(()=>{})
  setInterval(()=>check(),3000)
  document.addEventListener('visibilitychange',()=>check())
 }
 return {get canRemember(){return available},get blocked(){return blocked},get saved(){return savedCard},remember,forget,check}
}
