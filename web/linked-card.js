import {readDirectory,startup} from './card.js'
import {readText} from './kit.js'

// The optional write link is bound to an on-card ID. Older remembered
// directories stay read-only until the user explicitly links the camera.
export async function saved(operation,value,key='last'){
 const db=await new Promise((ok,fail)=>{
  const request=indexedDB.open('hackmera.connections',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('devices')
  request.onsuccess=()=>ok(request.result)
  request.onerror=()=>fail(request.error)
 })
 try{
  return await new Promise((ok,fail)=>{
   const loadLink=operation==='get'&&key==='last'
   const tx=db.transaction('devices',operation==='get'&&!loadLink?'readonly':'readwrite')
   const devices=tx.objectStore('devices')
   const result=operation==='put'?devices.put(value,key):devices[operation](key)
   // Retire the old opt-in and folder handle in the same transaction. Keep
   // the camera link and any reboot confirmation already in progress.
   if(loadLink)result.onsuccess=()=>{
    const link=result.result
    if(!link||!('automatic' in link||'backupDir' in link))return
    delete link.automatic
    delete link.backupDir
    delete link.last
    delete link.lastAt
    if(link.finish)delete link.finish.backup
    devices.put(link,key)
   }
   tx.oncomplete=()=>ok(result.result)
   tx.onabort=()=>fail(tx.error)
  })
 }finally{db.close()}
}
export function linkedCard(current,connected,lost,render,canOpen){
 let savedCard=null,running=false,seq=0,misses=0,blocked=false
 let paused=null,updatePhase=null
 // A tab refresh during an update must not reconnect the drive the user
 // just disconnected. Store only the ID, expected version and current step.
 const pauseKey='hackmera.update-wait'
 function setPhase(phase){
  if(phase===updatePhase)return
  updatePhase=phase
  try{
   if(phase)sessionStorage.setItem(pauseKey,JSON.stringify({link:savedCard.link,version:savedCard.finish.version,phase}))
   else sessionStorage.removeItem(pauseKey)
  }catch{}
 }
 function resumePhase(){
  try{
   const value=JSON.parse(sessionStorage.getItem(pauseKey))
   if(value?.phase==='eject')value.phase='unplug'
   if(value&&savedCard.link&&value.link===savedCard.link&&value.version===savedCard.finish?.version&&
    ['unplug','restart','previous','different','unavailable'].includes(value.phase))updatePhase=value.phase
  }catch{}
 }
 const available=!!window.showDirectoryPicker&&!!window.indexedDB
 async function store(value){
  await saved('put',value)
  if(!value.finish||value.link!==savedCard?.link)setPhase(null)
  savedCard=value;seq++;misses=0;blocked=false;paused=null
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
  seq++;misses=0;blocked=false;paused=null
  if(savedCard)await saved('delete')
  setPhase(null);savedCard=null
  render()
 }
 function disconnect(card){
  seq++;misses=0
  if(matches(card)&&savedCard.finish)setPhase('unplug')
  else paused=savedCard?{time:card.bootTime}:null
 }
 function leaveUpdate(){
  if(!updatePhase)return
  setPhase(null)
  // Stay disconnected until explicitly reconnected or the drive goes away.
  paused={time:null}
  seq++
 }
 async function check(gesture=false){
  if(!savedCard||running||document.hidden)return
  const {dir,target,link,finish}=savedCard,initial=current(),id=seq
  if(initial?dir!==initial.dir:!canOpen())return
  const stale=()=>id!==seq||initial!==current()
  // Only disappearance moves the unplug instruction forward. Losing access,
  // finding the wrong card and restarting on the old version need different UI.
  function waiting(phase){
   if(stale()||!finish||!link)return
   const changed=updatePhase!==phase
   setPhase(phase)
   if(initial)lost()
   else if(changed)render()
  }
  running=true
  try{
   const permission={mode:link?'readwrite':'read'}
   if(await dir.queryPermission(permission)!=='granted'){
    if(stale())return
    if(!gesture||await dir.requestPermission(permission)!=='granted'){
     if(stale())return
     if(!blocked){blocked=true;render()}
     if(initial)lost()
     return
    }
   }
   if(stale())return
   if(blocked){blocked=false;render()}
   if(paused&&!gesture){
    try{
     const log=await (await dir.getFileHandle('HACKLOG.TXT')).getFile()
     if(stale()||paused?.time==null||log.lastModified===paused.time)return
    }catch(error){
     if(stale()||error.name!=='NotFoundError')return
     paused=null;render()
     return
    }
   }
   if(paused){paused=null;render()}
   if(link){
    const marker=await readText(dir,'HMLINK.ID')
    if(stale())return
    if(marker!==link){
     if(finish)return waiting(marker===null?'restart':'different')
     throw Error('Different camera card.')
    }
   }
   const log=await (await dir.getFileHandle('HACKLOG.TXT')).getFile()
   const report=await log.slice(0,4096).text()
   if(stale())return
   const {boot,ready}=startup(report)
   if(!ready||boot[2]!==target){
    if(finish)return waiting('unavailable')
    throw Error('Waiting for this Hackmera card.')
   }
   // The camera clock can give consecutive boots identical FAT timestamps.
   // Detect a new boot from its report even if the whole unplug was missed.
   if(updatePhase&&finish&&boot[1]!==finish.version){
    if(updatePhase!=='unplug')waiting('previous')
    return
   }
   if(initial&&initial.report===report.trim()&&initial.bootTime===log.lastModified){
    // A quick power cycle can leave both the old boot message and its
    // timestamp unchanged. Detect a reverted file while sync is pending.
    if(!savedCard.sync||initial.syncLost){misses=0;return}
    const settings=await (await dir.getFileHandle('HACKMERA.DAT')).getFile()
    const header=new DataView(await settings.slice(0,8).arrayBuffer())
    if(stale())return
    if(header.byteLength===8&&header.getUint32(4,true)===initial.config.hash){misses=0;return}
   }
   const card=await readDirectory(dir)
   if(stale())return
   // A manual Kodak restore can leave the old Hackmera boot log behind.
   // Never reopen such a drive as an active installation automatically.
   if(card.restore){
    if(initial)lost()
    if(gesture)throw Error('Kodak restore files are still on this card.')
    return
   }
   if(!card.installed||card.target!==target||(link?card.link!==link:card.pending)){
    if(finish)return waiting('unavailable')
    throw Error('Waiting for the matching installation.')
   }
   if(updatePhase&&finish&&card.version!==finish.version)return waiting('previous')
   misses=0
   if(initial)lost()
   await connected(card)
  }catch(e){
   if(stale())return
   if(finish&&link){
    if(e.name==='NotAllowedError'||e.name==='SecurityError'){
     blocked=true
     if(initial)lost()
     else render()
    }else waiting(e.name==='NotFoundError'?'restart':'unavailable')
    return
   }
   if(initial&&++misses>=2)lost()
   if(gesture)throw Error('Reconnect the saved card or choose the camera drive again.')
  }finally{running=false}
 }
 if(available){
  saved('get').then(value=>{
   if(value&&!seq){savedCard=value;resumePhase();render();check()}
  }).catch(()=>{})
  setInterval(()=>check(),1500)
  document.addEventListener('visibilitychange',()=>check())
 }
 return {get canRemember(){return available},get blocked(){return blocked},get saved(){return savedCard},get paused(){return !!paused},get updatePhase(){return updatePhase},leaveUpdate,remember,forget,check,configure,matches,disconnect}
}
