import {readDirectory} from './card.js'
import {readText} from './kit.js'

// The optional write link is bound to an on-card ID. Older remembered
// directories stay read-only until the user explicitly links the camera.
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
 async function store(value){
  await saved('put',value)
  savedCard=value;seq++;misses=0;blocked=false
  render()
 }
 async function remember(card,managed=false){
  if(!available||!card?.installed||!card.dir)throw Error('Chrome could not remember this drive.')
  const same=managed&&card.link===savedCard?.link&&card.target===savedCard?.target
  await store({...(same?savedCard:{}),dir:card.dir,target:card.target,link:managed?card.link:null})
 }
 async function configure(card,changes){
  if(!matches(card))throw Error('This camera is no longer linked.')
  await store({...savedCard,...changes})
 }
 const matches=card=>!!(card?.installed&&savedCard?.link&&card.link===savedCard.link&&
  card.target===savedCard.target&&card.dir===savedCard.dir)
 async function forget(){
  seq++;misses=0;blocked=false
  if(savedCard)await saved('delete')
  savedCard=null
  render()
 }
 async function check(gesture=false){
  if(!savedCard||running||document.hidden)return
  const {dir,target,link}=savedCard,initial=current(),id=seq
  if(initial?dir!==initial.dir:!canOpen())return
  running=true
  try{
   const permission={mode:link?'readwrite':'read'}
   if(await dir.queryPermission(permission)!=='granted'){
    if(!gesture||await dir.requestPermission(permission)!=='granted'){
     if(!blocked){blocked=true;render()}
     if(initial&&id===seq&&initial===current())lost()
     return
    }
   }
   if(blocked){blocked=false;render()}
   if(link&&await readText(dir,'HMLINK.ID')!==link)throw Error('Different camera card.')
   const log=await (await dir.getFileHandle('HACKLOG.TXT')).getFile()
   const report=await log.slice(0,4096).text()
   if(!report?.startsWith('Hackmera ')||!report.includes(' '+target+' at ')||!report.includes('Ready. Films '))throw Error('Waiting for this Hackmera card.')
   if(initial&&initial.report===report.trim()&&initial.bootTime===log.lastModified){misses=0;return}
   const card=await readDirectory(dir)
   if(!card.installed||card.target!==target||(link?card.link!==link:card.pending))throw Error('Waiting for the matching installation.')
   if(id===seq&&initial===current()){
    misses=0
    if(initial)lost()
    await connected(card)
   }
  }catch(e){
   if(initial&&initial===current()&&id===seq&&++misses>=2)lost()
   if(gesture)throw Error('Reconnect the saved card or choose the camera drive again.')
  }finally{running=false}
 }
 if(available){
  saved('get').then(value=>{
   if(value&&!seq){savedCard=value;render();check()}
  }).catch(()=>{})
  setInterval(()=>check(),2200)
  document.addEventListener('visibilitychange',()=>check())
 }
 return {get canRemember(){return available},get blocked(){return blocked},get saved(){return savedCard},remember,forget,check,configure,matches}
}
