import {decodeConfig,readDirectory,startup} from './card.js'
import {completedInstaller,readText} from './kit.js'
import {saved} from './linked-card.js'
import {$,action} from './ui.js'

// A new installation has no link ID yet. Keep the read-only folder separate
// from the user's saved camera, backup folder and automatic update preferences.
const key='first-boot'
const waiting='Waiting for Hackmera to start. We’ll check this folder for up to 24 hours and open Overview automatically when you plug the camera back in.'
const manual='Automatic detection needs access to a folder that Chrome can reopen. After startup, choose the camera drive to open Overview.'
const permission='Chrome needs permission to read the camera folder again.'
const mismatch='The startup record doesn’t match this installer. Check that you plugged in the same camera and card.'

export function firstBoot({available,detected,removed,browse,refresh}){
 let pending=null,running=false,revision=0,resuming=false
 const box=$('first-boot')
 function status(message){
  if($('startup-status').textContent!==message)$('startup-status').textContent=message
  $('startup-access').hidden=message!==permission
  $('startup-snapshot').hidden=message!==manual&&message!==mismatch&&message!==permission
  $('startup-stop').hidden=!pending
  box.hidden=false
 }
 function stop(){
  revision++
  resuming=false
  box.hidden=true
  if(!pending)return
  pending=null
  saved('delete',null,key).catch(()=>{})
  refresh()
 }
 function start(card,install,release){
  $('step-5').append(box)
  if(!card?.dir){status(manual);return}
  const config=decodeConfig(install['HACKMERA.DAT'])
  pending={dir:card.dir,target:config.target,config:config.hash,version:release.version,module:release.sha256,
   update:Object.keys(install).find(n=>n.startsWith('JH_')),previous:card.report,expires:Date.now()+86400000}
  // A blocked browser database must not break the check in this tab.
  saved('put',pending,key).catch(()=>{})
  status(waiting)
  refresh()
  check()
 }
 async function resume(){
  const id=revision
  resuming=true
  try{
   const record=await saved('get',null,key)
   if(!record||revision!==id)return
   if(record.expires<=Date.now()){await saved('delete',null,key);return}
   pending=record
   $('step-0').append(box)
   status(waiting)
  }catch{}finally{
   resuming=false
   refresh()
   check()
  }
 }
 async function check(gesture=false){
  if(!pending||running||document.hidden||!available())return
  const job=pending,{dir}=job
  if(Date.now()>=job.expires){stop();return}
  const stale=()=>pending!==job||!available()
  running=true
  try{
   const access={mode:'read'}
   const granted=await (gesture?dir.requestPermission(access):dir.queryPermission(access))
   if(stale())return
   if(granted!=='granted'){status(permission);return}
   // A quick unplug and replug can happen between polls. Check the actual
   // report even when we never observed the drive disappear.
   const report=await readText(dir,'HACKLOG.TXT')
   if(stale())return
   if(report===null){
    status(waiting)
    await dir.getDirectoryHandle('DCIM')
    // On a reinstall the camera clock and startup text can be identical.
    // An absent log on a mounted card confirms the old one was moved away.
    if(!stale()&&job.previous){
     job.previous=''
     saved('put',job,key).catch(()=>{})
    }
    return
   }
   const {boot,ready}=startup(report)
   if(report.trim()===job.previous){status(waiting);return}
   if(!ready){status(report.includes('Stock mode.')?mismatch:waiting);return}
   // Reject a different installation before enumerating its photo folders.
   if(boot[1]!==job.version||boot[2]!==job.target||!report.includes('Applied config '+job.config.toString(16).padStart(8,'0')+'.')){
    status(mismatch)
    return
   }
   const card=await readDirectory(dir)
   if(stale())return
   if(!card.installed||card.restore||card.report!==report.trim()||card.settingsApplied!==true||
    card.config.target!==job.target||card.config.hash!==job.config||card.moduleHash!==job.module||
    (card.pending&&await completedInstaller(card)!==job.update)){
    if(!stale())status(mismatch)
    return
   }
   if(stale())return
   stop()
   detected(card)
  }catch(error){
   if(stale())return
   if(error.name==='NotAllowedError'||error.name==='SecurityError')status(permission)
   else if(error.name==='NotFoundError'){status(waiting);removed(dir)}
   else status(mismatch)
  }finally{running=false}
 }
 action('startup-access',()=>check(true))
 action('startup-stop',()=>{stop();status(manual)})
 action('startup-snapshot',browse)
 setInterval(()=>check(),1500)
 for(const event of ['focus','pageshow'])window.addEventListener(event,()=>check())
 document.addEventListener('visibilitychange',()=>check())
 return {get active(){return !!pending||resuming},resume,start,stop}
}
