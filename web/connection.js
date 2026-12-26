import {withCardLock} from './kit.js'
import {backupLabel,mediaSummary,saveMedia} from './backup.js'
import {updateGuide} from './update-guide.js'
import {readDirectory,preferFileInput,sensor} from './card.js'
import {grant,fresh,pair,software,release,cleanup,fullBackup,installUpdate,supportsPairedDelete} from './maintenance.js'
import {planMedia,returnMedia} from './media-transfer.js'
import {$,el,button,action,icon,dialog,close,toast} from './ui.js'

const picker=(id,startIn)=>window.showDirectoryPicker({id,mode:'readwrite',...(startIn?{startIn}:{})})
const syncConfirmation='Sync confirmed. The camera loaded your settings and film simulations.'
const row=(title,body,...actions)=>el('div',{className:'care-row'},el('div',{},el('h2',{},title),el('p',{className:'fineprint'},body)),...actions)
export function connection(current,linking,attach,refresh,browse){
 let entry=null,message='',failed=false,job=null,percent=null,request=0,checked=0
 let preparing=false,finished=null,leaveGuide=false,zip=null
 // The last boot confirmation can still be on screen when the next edit
 // begins. Don't cover the filter list or imply that new edits were applied.
 for(const section of ['page-camera','page-films'])$(section).addEventListener('input',()=>{
  if($('toast').textContent===syncConfirmation)$('toast').hidden=true
  if(message===syncConfirmation){message='';refresh()}
 })
 const viewing=()=>location.hash==='#install'||!location.hash
 function show(){
  location.hash='install'
  $('installed').scrollIntoView({block:'start'})
 }
 function login(){
  if(job)return show()
  const linux=preferFileInput(),original=current()
  const existing=original?.installed&&!original.restore&&original.dir
  const instructions=existing?
   el('p',{},'Allow Chrome to edit files on ',el('strong',{},existing.name||'the connected drive'),' to sync settings and film simulations.'):
   el('p',{},'Plug in your Charmera with its card inside. Choose the drive containing ',el('strong',{},'HACK.BIN'),' and allow Chrome to edit files.')
  const extra=[]
  if(linux&&!existing){
   extra.push(el('p',{},'If you set a permanent location for your drive, choose it there. For example, ',el('strong',{},'Pictures → Hackmera Camera'),'.'))
   const help=el('details',{className:'link-help'},el('summary',{},'Chrome says it can’t open the folder',icon('ChevronDown')),
    el('p',{},'Chrome blocks some Linux drive locations, including /run/media. Use Disks to give this drive its own folder inside Pictures. Pick a new, empty folder and keep your photo backups separate.'),
    el('p',{},'For viewing photos and videos, you can also open the drive read-only.'))
   extra.push(help)
  }
  async function link(reuse){
   if(original!==current())throw Error('The camera changed. Open Link camera again.')
   if(reuse&&!await grant(existing,true))throw Error('Editing permission was declined. You can still browse photos and videos.')
   const card=reuse?await fresh(original):await readDirectory(await picker('hackmera-drive',linux?'pictures':undefined))
   if(original!==current()||!$('modal').open)return
   if(card.restore&&card.warning===card.restore.message){
    close()
    attach(card)
    location.hash='restore'
    return
   }
   if(!card.installed)throw Error(card.warning||'No successful Hackmera startup found. Choose the installed camera drive or open it read-only.')
   const manifest=await release(card.target)
   if(original!==current()||!$('modal').open)return
   const linked=await pair(card,manifest)
   if(original!==current())return
   await linking.remember(linked,true)
   close()
   if(location.hash!=='#restore')location.hash='install'
   attach(linked)
   await online(linked,manifest)
  }
  if(existing)extra.push(button('Link this camera',()=>link(true),'Usb','primary'))
  dialog(existing?'Link this camera?':'Link a camera running Hackmera',instructions,
   el('p',{},'Hackmera saves a small ID on this card, remembers it in this browser and removes the verified installer after a successful startup. Photos and videos stay on this computer.'),
   ...extra,button('Choose camera drive',()=>link(false),'FolderOpen',existing?'secondary':'primary'),
   existing?button('Keep read-only access',close,null,'muted'):button('Open read-only instead',()=>{close();return browse()},null,'muted'))
 }
 function label(card){
  if(job)return job.copying?'Copying · '+percent+'%':percent==null?'Updating…':'Backing up · '+percent+'%'
  if(!linking.matches(card))return 'Link camera'
  if(card.syncLost)return 'Check sync'
  if(failed)return 'Check camera'
  if(!entry)return 'Checking software…'
  if(card.pending)return 'Check update file'
  const state=software(card,entry)
  if(state==='restart'||state==='settings')return 'Restart needed'
  if(state==='available')return 'Update available'
  return 'Camera linked'
 }
 function render(){
  const card=current(),saved=linking.saved,linked=linking.matches(card)
  if(zip&&zip.card!==card)zip=null
  const waiting=!card&&saved?.link&&saved.finish&&!leaveGuide
  const away=$('update-wait'),panel=$('device-care')
  away.hidden=!waiting
  away.replaceChildren()
  $('link-camera').hidden=!!card?.installed
  document.querySelector('nav a[href="#install"]').textContent=card?.installed||waiting?'Overview':'Install'
  if(!card?.installed){
   $('guide-film-name').textContent=''
   panel.replaceChildren()
   if(waiting){
    const phase=linking.updatePhase||(linking.blocked?'permission':null)
    away.append(el('h1',{},'Finish your update'))
    if(!phase)away.append(el('p',{role:'status'},'Checking the camera drive…'))
    else{
     const stage=['restart','different'].includes(phase)?4:3
     const status=linking.blocked?'Camera access needed':phase==='unplug'?'Disconnected from Hackmera':
      phase==='previous'?'Restart still needed':phase==='different'?'Different card connected':
      phase==='unavailable'?'Checking the camera drive…':'Waiting for the camera to restart'
     away.append(el('p',{className:'update-status',role:'status'},status),
      updateGuide({stage,version:saved.finish.version,saved,phase,blocked:linking.blocked,
       actions:{reconnect:()=>linking.check(true),leave:()=>{leaveGuide=true;linking.leaveUpdate();refresh()}}}))
    }
   }
   return
  }
  leaveGuide=false
  // A second sync can start without disconnecting after the previous boot.
  if(message===syncConfirmation&&(card.settingsApplied!==true||saved?.sync))message=''
  const items=[]
  let updating=false
  $('installed-info').textContent=sensor(card.target)+' · '+card.target+' · Last startup '+card.version
  const lastFilm=card.config.films.at(-1)
  $('guide-film-name').textContent=lastFilm?.name||''
  $('guide-film').hidden=!lastFilm
  $('guide-no-films').hidden=!!lastFilm
  $('guide-pair').hidden=!supportsPairedDelete(card)
  $('installed').querySelector('h1').textContent=linked?'Camera linked':'Hackmera detected'
  if(!linked){
   items.push(row('Connect directly','Remember this card, sync changes in both directions and clean up the completed installer.',button('Link camera',login,'Usb','primary')))
  }else if(entry){
   const state=software(card,entry)
   const complete=finished===card.link&&state==='current'
   updating=state==='available'&&preparing&&!card.pending
   if(!card.pending&&(updating||state==='restart'||complete)){
    const ready=!!zip||!card.mediaFiles.length
    const stage=complete?5:state==='restart'?3:ready?2:1
    items.push(updateGuide({stage,version:entry.version,saved,progress:percent,reason:updating?message:'',failed,
     media:stage===1?mediaSummary(card):'',download:zip,
     actions:{
      busy:!!job,applied:card.settingsApplied,download:downloadZip,start:startUpdate,cancel:()=>job?.abort(),
      later:()=>{preparing=false;zip=null;message='';failed=false;refresh()},
      done:()=>{finished=null;message='';refresh();show()}
     }}))
   }else if(!card.pending&&state==='available'){
    const update=button('Update Hackmera',()=>{
     preparing=true;zip=null;message='';failed=false;refresh()
     $('update-steps').querySelector('[aria-current] h2').focus({preventScroll:true})
     $('update-steps').scrollIntoView({block:'nearest'})
    },'Download','primary')
    update.id='start-update'
    update.disabled=!!job
    items.push(row('Hackmera '+entry.version+' available','Review the update before installing. Your settings and film simulations stay on the camera.',update))
   }else if(!card.pending){
    if(card.syncLost)items.push(row(card.syncLost==='previous'?'The camera kept the previous settings':'The settings file changed',
     'The last sync couldn’t be confirmed. Check the drive for errors before retrying. Your simulations are still in this browser.',button('Review sync',()=>$('send').click(),'FolderSync','primary')))
    else if(state==='current')items.push(row('Up to date','Hackmera '+entry.version+(card.settingsApplied?' · The camera loaded these settings.':''),
     ...(!job?[button('Check for updates',()=>online(card),null,'muted')]:[])))
    else if(state==='settings')items.push(row('Waiting for camera confirmation','After your computer finishes writing, unplug USB-C and restart. Plug back in to check that the camera loaded your settings and film simulations.'))
    if(state==='unknown')items.push(row('Software unrecognised','Check the version and camera before continuing.'))
   }
   if(!job&&!card.pending&&!complete&&['current','settings'].includes(state)){
    if(card.mediaFiles.length)items.push(row('Media backup',mediaSummary(card),button(backupLabel,downloadZip,'Download')))
    items.push(el('details',{className:'link-help'},el('summary',{},'Full backup and photo recovery',icon('ChevronDown')),
     el('p',{},'Save a verified copy of your media, settings and software to a folder on your computer. Use a full backup to copy missing photos or videos back to this card.'),
     el('div',{className:'row'},button('Create full backup',backupFolder,'FolderOpen'),
      button('Copy photos back',chooseMedia,null,'muted'))))
   }
  }else if(!failed)items.push(el('p',{role:'status'},'Checking your camera software…'))
  if(!updating){
   if(message)items.push(el('output',{className:failed?'caution':job?'':'success',role:'status'},message))
   if(percent!=null&&job){
    items.push(el('progress',{value:percent,max:100,ariaLabel:job.copying?'Copying to camera':'Preparing backup'}))
    if(!job.copying)items.push(button('Cancel backup',()=>job?.abort(),null,'muted'))
   }
   if(failed&&!job&&linked)items.push(button('Check again',()=>online(card),null,'secondary'))
  }
  panel.replaceChildren(...items)
  $('update-card').disabled=card.pending||!!job
  $('refresh-installed').disabled=!!job
  if(card.restore)$('cleanup').textContent=card.restore.message
  else if(!linked&&card.pending)$('cleanup').textContent='An update is on the drive. Link the camera to remove a completed Hackmera installer automatically. Leave any unknown update in place until you identify it.'
  else if(card.pending)$('cleanup').textContent='This update file could not be verified as a completed Hackmera installer. It has been left in place. Check it before syncing.'
 }
 function statusButton(card){
  return button(label(card),linking.matches(card)?show:login,null,'care-status'+(linking.matches(card)&&!failed&&!card.syncLost?' live':''))
 }
 async function chooseMedia(){
  const card=current()
  const folder=await window.showDirectoryPicker({id:'hackmera-originals',startIn:'pictures',mode:'read'})
  const plan=await planMedia(card,folder)
  if(card!==current()||!linking.matches(card))return
  const selected=new Set()
  const copy=button('Copy to camera',async()=>{
   if(job||!selected.size||card!==current()||!linking.matches(card))throw Error('Check the camera and try again.')
   close()
   const task=job=new AbortController()
   task.copying=true
   function progress(n){
    if(job!==task)return
    percent=n;failed=false
    message='Copying and verifying originals · '+n+'%. Leave USB-C connected.'
    refresh()
   }
   try{
    progress(0)
    const updated=await returnMedia(card,plan,selected,progress)
    if(job!==task||current()!==card)return
    message='Copied and verified '+selected.size+(selected.size===1?' item.':' items.')+' Existing camera files were left untouched.'
    attach(updated)
   }catch(e){
    if(job===task){failed=true;message=e.message}
   }finally{
    if(job===task){job=null;percent=null;refresh();if(!viewing())toast(message)}
   }
  },'Upload','primary')
  copy.disabled=true
  const items=plan.shots.map(({key,name,parts})=>{
   const check=el('input',{type:'checkbox'})
   check.onchange=()=>{
    if(check.checked)selected.add(key)
    else selected.delete(key)
    copy.disabled=!selected.size
    copy.textContent=selected.size?'Copy to camera · '+selected.size:'Copy to camera'
   }
   return el('label',{},check,el('span',{},name),el('small',{},parts.length>1?'Includes companion files':''))
  })
  dialog('Copy photos back',el('strong',{},folder.name),
   el('p',{},items.length?'Choose original photos or videos. Matching RAW files and shot details come with them.':'No missing camera photos or videos in this backup.'),
   ...(plan.skipped?[el('p',{},'Skipped '+plan.skipped+' already on the camera. Existing files are never replaced.')]:[]),
   ...(items.length?[el('div',{className:'sync-list'},...items),copy]:[]),
   button('Close',close,null,'muted'))
 }
 async function backupTask(folder){
  const card=current()
  if(job||!linking.matches(card)||card.pending)return
  const task=job=new AbortController()
  zip=null
  function report(msg,n){
   if(task!==job)return
   percent=n
   message=msg+' · '+n+'%. Keep USB-C connected.'
   failed=false
   refresh()
  }
  try{
   if(folder){
    report('Checking backup folder',0)
    const name=await fullBackup(card,folder,report,task.signal,entry)
    if(task!==job||current()!==card)return
    message='Backup verified in '+name+'.'
   }else{
    report('Preparing ZIP',0)
    const note=await withCardLock(()=>saveMedia(card,task.signal,n=>report('Preparing ZIP',n)))
    if(task!==job||current()!==card)return
    // A browser download is a handoff, not proof the ZIP reached the disk.
    // Wait for a separate, explicit install action on this same connection.
    if(preparing){zip={card,message:note};message=''}
    else message=note
   }
   if(!viewing())toast(message||'Check the photo and video ZIP, then return to Overview to install the update.')
  }catch(e){
   if(task!==job)return
   failed=true
   message=task.signal.aborted||e.name==='AbortError'?'Backup cancelled. The card software is unchanged.':
    e.name==='Error'?e.message:'Couldn’t finish the backup. Check free space and the camera connection, then try again.'
   if(!viewing())toast(message)
  }finally{
   if(job===task){
    job=null;percent=null;refresh()
    if(zip&&viewing())$('update-steps')?.querySelector('[aria-current] h2')?.focus({preventScroll:true})
   }
  }
 }
 const downloadZip=()=>backupTask(null)
 async function backupFolder(){
  const card=current()
  const folder=await picker('hackmera-backups','pictures')
  if(card===current()&&!preparing)return backupTask(folder)
 }
 async function startUpdate(){
  const card=current()
  if(job||!preparing||!linking.matches(card)||card.pending||software(card,entry)!=='available')return
  if(card.mediaFiles.length&&zip?.card!==card)return
  const task=job=new AbortController()
  let updated
  function report(text){
   if(task!==job)return
   message=text+'. Keep USB-C connected.'
   failed=false
   refresh()
  }
  try{
   report('Checking the camera and update')
   updated=await installUpdate(card,{download:zip,known:entry,progress:report,signal:task.signal})
   if(task!==job||current()!==card)return
   await linking.configure(card,{finish:{version:entry.version,media:zip?'zip':'empty'}})
   if(task!==job||current()!==card)return
   message=''
   if(!viewing())toast('Update verified. Open Overview to finish the update.')
  }catch(e){
   if(task!==job)return
   failed=true
   message=e.message
   if(!viewing())toast(message)
  }finally{
   if(job===task){
    job=null
    if(updated&&card===current()){preparing=false;zip=null;attach(updated)}
    refresh()
   }
  }
 }
 async function online(card,known){
  if(job||current()!==card||!linking.matches(card))return
  const id=++request,previous=entry
  const stale=()=>id!==request||card!==current()||!linking.matches(card)
  entry=null;message='';failed=false;checked=Date.now();refresh()
  try{
   if(linking.saved.sync?.hash===card.config.hash&&card.settingsApplied===true&&!card.pending){
    await linking.configure(card,{sync:null})
    if(stale())return
    message=syncConfirmation
    if(!viewing())toast(message)
   }
   const info=known||await release(card.target)
   if(stale())return
   entry=info
   if(card.pending&&location.hash!=='#restore'){
    const after=await cleanup(card,entry)
    if(stale())return
    if(!after.pending){
     card=after
     attach(card)
     message='Completed installer removed. Your camera files are ready.'
    }
   }
   if(!card.pending&&location.hash!=='#restore'){
    const state=software(card,entry)
    if(state==='restart'&&linking.saved.finish?.version!==entry.version){
     await linking.configure(card,{finish:{version:entry.version}})
    }else if(['current','settings'].includes(state)&&linking.saved.finish?.version===card.version){
     finished=card.link
     await linking.configure(card,{finish:null})
    }else if(state==='available'&&!viewing()&&entry.sha256!==previous?.sha256){
     toast('Hackmera '+entry.version+' is available. Open Overview to review the update.')
    }
   }
  }catch(e){if(!stale()){message=e.message;failed=true}}
  if(id===request)refresh()
 }
 function reset(){
  job?.abort();job=null;entry=null;message='';failed=false;percent=null;request++;preparing=false;finished=null;zip=null
 }
 action('link-camera',login)
 // A release can arrive while a camera stays plugged in. Avoid interrupting
 // Restore, a sync review, an active transfer or a previous failed update.
 function recheck(){
  const card=current()
  if(!document.hidden&&!job&&!failed&&!$('modal').open&&location.hash!=='#restore'&&linking.matches(card)&&
   !preparing&&!linking.saved.finish&&Date.now()-checked>=15*60*1000)online(card)
 }
 setInterval(recheck,60000)
 document.addEventListener('visibilitychange',recheck)
 window.addEventListener('beforeunload',event=>{
  if(job){event.preventDefault();event.returnValue=true}
 })
 return {online,login,render,statusButton,show,reset,get busy(){return !!job}}
}
