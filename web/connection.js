import {updateGuide} from './update-guide.js'
import {readDirectory,preferFileInput,sensor} from './card.js'
import {grant,fresh,pair,software,release,cleanup,maintain,checkDestination,supportsPairedDelete} from './maintenance.js'
import {planMedia,returnMedia} from './media-transfer.js'
import {$,el,button,action,icon,dialog,close,toast} from './ui.js'

const picker=(id,startIn)=>window.showDirectoryPicker({id,mode:'readwrite',...(startIn?{startIn}:{})})
const syncConfirmation='Sync confirmed. The camera loaded your settings and film simulations.'
const row=(title,body,...actions)=>el('div',{className:'care-row'},el('div',{},el('h2',{},title),el('p',{className:'fineprint'},body)),...actions)
export function connection(current,linking,attach,refresh,browse){
 let entry=null,message='',failed=false,job=null,percent=null,request=0,checked=0
 let preparing=false,finished=null,leaveGuide=false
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
 function notice(text,error=false){
  message=text;failed=error
  render()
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
   const state=software(card,entry),folder=saved.backupDir
   const complete=finished===card.link&&state==='current'
   updating=state==='available'&&preparing&&!card.pending
   if(!card.pending&&(updating||state==='restart'||complete)){
    const stage=complete?5:state==='restart'?3:job&&percent==null?2:1
    items.push(updateGuide({stage,version:entry.version,saved,progress:percent,reason:updating?message:'',failed,
     actions:{
      busy:!!job,applied:card.settingsApplied,folder:setup,start:()=>transfer(true),cancel:()=>job?.abort(),
      later:()=>{preparing=false;message='';failed=false;refresh()},
      done:()=>{finished=null;message='';refresh();show()}
     }}))
   }else if(!card.pending&&state==='available'){
    const update=button('Update Hackmera',()=>{
     preparing=true;message='';failed=false;refresh()
     $('update-steps').querySelector('h2').focus({preventScroll:true})
     $('update-steps').scrollIntoView({block:'nearest'})
    },'Download','primary')
    update.id='start-update'
    update.disabled=!!job
    items.push(row('Hackmera '+entry.version+' available','Start with a verified backup. Your settings and film simulations stay on the camera.',update))
   }else if(!card.pending){
    if(card.syncLost)items.push(row(card.syncLost==='previous'?'The camera kept the previous settings':'The settings file changed',
     'The last sync couldn’t be confirmed. Check the drive for errors before retrying. Your simulations are still in this browser.',button('Review sync',()=>$('send').click(),'FolderSync','primary')))
    else if(state==='current')items.push(row('Up to date','Hackmera '+entry.version+(card.settingsApplied?' · The camera loaded these settings.':''),
     ...(!job?[button('Check for updates',()=>online(card),null,'muted')]:[])))
    else if(state==='settings')items.push(row('Waiting for camera confirmation','After your computer finishes writing, unplug USB-C and restart. Plug back in to check that the camera loaded your settings and film simulations.'))
    if(state==='unknown')items.push(row('Software unrecognised','Automatic changes are paused. Check the version and camera before continuing.'))
   }
   if(!job&&!card.pending&&state!=='unknown'&&!updating){
    if(!folder&&state!=='available'){
     items.push(row('Automatic updates','Choose a folder on your computer to turn on automatic updates. Each update starts with a verified backup of your media, settings and previous version.',button('Choose backup folder',setup,'FolderOpen','primary')))
    }else if(folder){
     const title=saved.automatic?'Automatic updates on':'Automatic updates off'
     const last=saved.lastAt?'Last verified backup '+new Date(saved.lastAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Backups are verified before every update.'
     items.push(row(title,el('span',{title:saved.last||''},'Backup folder · '+folder.name,el('br'),last),
      button('Back up now',()=>transfer(false),'Download')))
     items.push(el('div',{className:'row'},
      button('Copy photos back',chooseMedia,null,'muted'),
      button('Change folder',setup,null,'muted'),
      button(saved.automatic?'Turn off automatic updates':'Turn on automatic updates',async()=>{
       await linking.configure(card,{automatic:!saved.automatic})
       if(!saved.automatic&&state==='available')await transfer(true)
      },null,'muted')))
    }
   }
  }else if(!failed)items.push(el('p',{role:'status'},'Checking your camera software…'))
  if(!updating){
   if(message)items.push(el('output',{className:failed?'caution':job?'':'success',role:'status'},message))
   if(percent!=null&&job){
    items.push(el('progress',{value:percent,max:100,ariaLabel:job.copying?'Copying to camera':'Verifying backup'}))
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
 async function setup(){
  const card=current(),settings=linking.saved
  const folder=await picker('hackmera-backups','pictures')
  if(current()!==card||!linking.matches(card))return
  await checkDestination(card.dir,folder)
  if(!await grant(folder))throw Error('Choose a writable folder on your computer.')
  await linking.configure(card,{backupDir:folder,automatic:settings.backupDir?settings.automatic:true,last:null,lastAt:null})
  if(linking.saved.automatic&&software(card,entry)==='available')await transfer(true)
  else notice('Backup folder saved. Your next update will start with a verified backup.')
 }
 async function chooseMedia(){
  const card=current()
  const folder=await window.showDirectoryPicker({id:'hackmera-originals',startIn:linking.saved.backupDir,mode:'read'})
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
 async function transfer(update,automatic=false){
  const card=current(),saved=linking.saved
  if(job||!linking.matches(card)||!saved.backupDir)return
  const task=job=new AbortController()
  if(update)preparing=true
  let updated=null,backup
  percent=0
  function report(msg,n){
   if(task!==job)return
   percent=n
   message=msg+(n==null?'':' · '+n+'%')+'. Leave USB-C connected.'
   failed=false
   refresh()
  }
  try{
   report('Checking backup folder',0)
   if(!await grant(saved.backupDir,!automatic))throw Error('Chrome needs permission for your backup folder. Choose '+(update?'Back up and update':'Back up now')+' to allow access.')
   if(current()!==card||saved!==linking.saved)throw Error('Camera connection changed. Try again.')
   const result=await maintain(card,saved.backupDir,{update,progress:report,signal:task.signal,known:entry})
   if(task!==job||current()!==card)return
   backup=result.backup;updated=result.card
   if(result.entry)entry=result.entry
   await linking.configure(card,{last:backup,lastAt:Date.now(),...(update?{finish:{version:entry.version,backup}}:{})})
   message=update?'Backup and update verified. Your settings and film simulations are unchanged.':'Backup verified in '+backup+'.'
   failed=false
   if(!viewing())toast(message)
  }catch(e){
   if(task!==job)return
   failed=true
   message=task.signal.aborted?'Backup cancelled. The card software is unchanged.':e.message
   if(!viewing())toast(message)
  }finally{
   if(job===task){
    job=null;percent=null
    if(updated&&card===current())attach(updated)
    refresh()
   }
  }
 }
 async function online(card,known){
  if(job||current()!==card||!linking.matches(card))return
  const id=++request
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
     await linking.configure(card,{finish:{version:entry.version,backup:linking.saved.last}})
    }else if(['current','settings'].includes(state)&&linking.saved.finish?.version===card.version){
     finished=card.link
     await linking.configure(card,{finish:null})
    }else if(state==='available'&&linking.saved.automatic&&!preparing)await transfer(true,true)
   }
  }catch(e){if(!stale()){message=e.message;failed=true}}
  if(id===request)refresh()
 }
 function reset(){
  job?.abort();job=null;entry=null;message='';failed=false;percent=null;request++;preparing=false;finished=null
 }
 action('link-camera',login)
 // A release can arrive while a camera stays plugged in. Avoid interrupting
 // Restore, a sync review, an active transfer or a previous failed update.
 function recheck(){
  const card=current()
  if(!document.hidden&&!job&&!failed&&!$('modal').open&&location.hash!=='#restore'&&linking.matches(card)&&
   linking.saved.automatic&&Date.now()-checked>=15*60*1000)online(card)
 }
 setInterval(recheck,60000)
 document.addEventListener('visibilitychange',recheck)
 window.addEventListener('beforeunload',event=>{
  if(job){event.preventDefault();event.returnValue=true}
 })
 return {online,login,render,statusButton,show,reset,get busy(){return !!job}}
}
