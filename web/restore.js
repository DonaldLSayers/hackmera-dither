import {checkDestination,compareFiles,packRestore,restoreNames} from './kit.js'
import {inspectCard,verificationFolder} from './card.js'
import {mediaBackup} from './backup.js'
import {checkDestination as checkBackup,copyRestore,grant} from './maintenance.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,action,pick,download} from './ui.js'

function mismatched(card,family){
 const expected=references[family].target
 return (card?.target&&card.target!==expected)||(card?.config?.target&&card.config.target!==expected)||
  (card?.family&&card.family!==family)
}
export function restorePage(cameraModule,zip,connect,access){
 let card=null,family=null,prepared=null,original=null,revision=0,request=null,busy=false
 let direct=false,chosenFolder=null,invalidCopy=false
 const backup=mediaBackup('restore-backup',gate)
 const linked=()=>!!card&&access.linked(card)
 const canCopy=()=>linked()&&!card.pending&&!card.staged
 // The user can set a backup location in Overview without changing cards.
 const destination=()=>chosenFolder||(canCopy()?access.folder():null)
 const checked=id=>$(id).checked
 const confirmed=()=>family&&checked('restore-confirm')
 const ready=()=>confirmed()&&checked('restore-ready')
 const intro=$('restore-intro').textContent
 const sessionKey='hackmera.restore-steps'
 function identification(){
  const known=linked()&&!!family
  $('restore-intro').hidden=!!prepared||known
  $('restore-intro').textContent=linked()?'Choose an original Kodak JPEG from this camera or confirm its sensor independently.':intro
  $('restore-change').hidden=!!prepared||!known
  $('restore-options').hidden=!!prepared||known&&$('restore-change').getAttribute('aria-expanded')!=='true'
  $('restore-link').hidden=linked()||!window.showDirectoryPicker
  $('restore-connect').hidden=linked()
  $('restore-fallback').hidden=!card||canCopy()||!!prepared
  $('restore-fallback').textContent=card?.pending||card?.staged?
   'This card already has an update file. Move it off the card before copying the two files from the ZIP.':
   'This drive is open for reading. Use the ZIP below or link the camera for direct transfer.'
 }
 function gate(){
  const locked=busy||backup.active
  const copied=prepared&&(direct||checked('restore-copied'))&&!invalidCopy
  const started=copied&&checked('restore-restarted')
  const complete=started&&checked('restore-done')
  progress('restore-steps',complete?6:started?5:copied?4:ready()?3:confirmed()?2:1)
  backup.disabled=busy
  for(const id of ['restore-confirm','restore-change','restore-jpeg','restore-manual','restore-link','restore-connect','restore-auto','restore-zip','restore-folder'])
   $(id).disabled=locked||!!prepared
  $('restore-ready').disabled=locked||!!prepared||!confirmed()
  $('restore-method').hidden=!canCopy()||!!prepared
  $('restore-auto').setAttribute('aria-pressed',String(direct))
  $('restore-zip').setAttribute('aria-pressed',String(!direct))
  identification()
  $('restore-automatic').hidden=!direct||!!prepared
  const folder=destination()
  $('restore-destination').textContent='Hackmera will save and verify a new backup of your photos, videos, settings and camera files '+(folder?'in “'+folder.name+'”.':'in a folder you choose on your computer.')
  $('restore-folder').textContent=folder?'Choose another backup folder':'Choose backup folder'
  $('restore-backup').hidden=direct||!!prepared
  $('restore-charge').querySelector('span').textContent=direct?'My camera is fully charged. I understand that restoring resets settings.':'My camera is fully charged and I’ve backed up my files. Restoring resets settings.'
  $('restore-heading').textContent=direct?'Transfer Kodak software':'Copy Kodak software from a ZIP'
  $('restore-explain').textContent=direct?'Keep USB-C connected. After checking the backup, Hackmera will copy and verify both files, then unlink this camera. The restore starts the next time you turn it on.':'Save the ZIP on your computer. You’ll copy the two files inside to the camera drive.'
  $('restore-explain').hidden=!!prepared
  $('restore-direct').hidden=!direct||!!prepared
  $('restore-download').hidden=$('restore-alternative').hidden=direct||!!prepared
  $('restore-origin').hidden=!family||!!prepared
  $('restore-direct').disabled=locked||!ready()||!canCopy()||!direct
  $('restore-download').disabled=$('restore-local').disabled=locked||!ready()||direct
  $('restore-copy').hidden=!prepared
  $('restore-instructions').hidden=$('restore-manual-check').hidden=$('restore-repeat').hidden=direct||!!prepared?.resumed
  $('restore-downloads').hidden=!!prepared?.resumed
  $('restore-switch').hidden=!direct||locked||!!prepared||!$('restore-status').classList.contains('caution')
  $('restore-again').disabled=$('restore-verify').disabled=locked
  $('restore-copied').disabled=locked||invalidCopy
  $('restore-restarted').disabled=locked||!copied
  $('restore-done').disabled=locked||!started
  if(!copied)$('restore-restarted').checked=false
  if(!started)$('restore-done').checked=false
  $('restore-eject').textContent=invalidCopy?'Keep the camera off. Fix the copy and check it again before continuing.':
   'Once both files are in place, safely eject the camera drive and unplug USB-C. If you used a reader, put the card back in the powered-off camera.'
  // A refresh after ejecting must keep the camera instructions. Never
  // persist permission to copy, a drive handle, photo data or firmware.
  if(prepared)try{
   if(copied&&!complete)sessionStorage.setItem(sessionKey,JSON.stringify({family,direct,started:!!started}))
   else sessionStorage.removeItem(sessionKey)
  }catch{}
  note('restore-result',complete?'Kodak software restored. You can now clean up the card.':'','success')
 }
 function reset(){
  revision++
  request?.abort()
  if(prepared)try{sessionStorage.removeItem(sessionKey)}catch{}
  request=family=prepared=original=null
  busy=invalidCopy=false
  direct=canCopy()
  chosenFolder=null
  $('restore-name').textContent=''
  $('restore-change').setAttribute('aria-expanded','false')
  $('restore-bar').hidden=true
  for(const input of $('restore-steps').querySelectorAll('input[type=checkbox]'))input.checked=false
  for(const d of $('restore-steps').querySelectorAll('details'))d.open=false
  $('restore-evidence').hidden=$('restore-version').hidden=true
  $('restore-jpeg').querySelector('span').textContent='Choose an original JPEG'
  for(const id of ['restore-family','restore-status','restore-saved','restore-check'])note(id,'')
  gate()
 }
 function identify(type,via,file){
  reset()
  const byPhoto=via==='photo'
  if(byPhoto)$('restore-jpeg').querySelector('span').textContent='Choose another JPEG'
  if(!type){
   note('restore-family',byPhoto?'We couldn’t identify the sensor from '+file+'. Try another original JPEG. An unknown photo does not identify a later camera.':'No confirmed Hackmera startup on this card. Choose an original JPEG taken before installation.','caution')
   return
  }
  const ref=references[type]
  if(mismatched(card,type)){
   note('restore-family','The selected sensor and camera card disagree. Check that the card and photo belong to the same camera. Disconnect the wrong card before trying again.','caution')
   return
  }
  family=type
  const reason=via==='resume'?'Restore prepared earlier in this tab':byPhoto?file+' matches the earlier sensor':via==='card'?'The last successful Hackmera startup used '+ref.target:'Sensor selected manually'
  note('restore-family',reason+' · '+ref.sensor+'.',via==='manual'?'caution':'success')
  $('restore-evidence').hidden=$('restore-version').hidden=false
  $('restore-evidence').querySelector('span').textContent=via==='resume'?'I confirmed the camera before copying the restore files.':byPhoto?'I took this photo on this camera with Kodak software.':
   via==='card'?'This card was last used with the camera I want to restore.':'I independently confirmed that my camera uses the '+ref.sensor+' sensor.'
  $('restore-title').textContent='Kodak '+ref.target+' for '+ref.sensor
  $('restore-source').href=source(ref)
  $('restore-help').textContent=type==='early'&&via==='card'?'This release supports the earlier sensor. We’ve tested it on one physical camera.':
   type==='early'?'A JPEG can’t distinguish v006 from v008. This restores v008 for both. We’ve tested it on one physical camera.':
   'Experimental. We’ve tested this restore in a simulator only. Use it only with a confirmed OV9732 camera.'
  gate()
 }
 function load(next){
  card=next
  backup.load(next)
  if(!next&&prepared)return // Keep the remaining steps visible after ejection.
  if(!next&&busy&&direct){
   request?.abort()
   return
  }
  if(next?.installed)identify(next.target==='v008'?'early':'late','card')
  else if(next?.sample&&next.family)identify(next.family,'photo',next.sample.name)
  else if(next)identify(null,'card')
  else reset()
 }
 action('restore-again',()=>{reset();load(card);focusTitle($('restore-identify').querySelector('h2'))})
 action('restore-change',()=>{
  const change=$('restore-change')
  change.setAttribute('aria-expanded',String(change.getAttribute('aria-expanded')!=='true'))
  identification()
 })
 action('restore-link',access.link)
 action('restore-connect',()=>connect('restore'))
 action('restore-manual',()=>chooseSensor(type=>identify(type,'manual')))
 action('restore-jpeg',()=>pick('.jpg,.jpeg',async f=>{
  reset()
  const id=revision
  try{
   const result=await checkPhoto(f)
   if(id===revision)identify(result,'photo',f.name)
  }catch{if(id===revision)note('restore-family','Couldn’t read this photo. Choose an original JPEG from this camera.','caution')}
 }))
 $('restore-confirm').onchange=()=>{$('restore-ready').checked=false;gate()}
 for(const id of ['restore-ready','restore-copied','restore-restarted','restore-done'])$(id).onchange=gate
 function method(auto){
  if(auto===direct||busy||prepared||!canCopy())return
  direct=auto
  $('restore-ready').checked=false
  note('restore-status','')
  gate()
 }
 action('restore-auto',()=>method(true))
 action('restore-zip',()=>method(false))
 action('restore-switch',()=>{
  method(false)
  $('restore-protect').scrollIntoView({block:'start'})
 })
 async function chooseFolder(){
  const selected=card
  const dest=await window.showDirectoryPicker({id:'hackmera-backups',mode:'readwrite',startIn:'pictures'})
  await checkBackup(selected.dir,dest)
  if(!await grant(dest))throw Error('Choose a writable folder on your computer.')
  if(selected!==card||!canCopy())throw Error('The camera changed. Check the drive and try again.')
  chosenFolder=dest
  gate()
 }
 action('restore-folder',chooseFolder)
 function showFilename(name){
  // Keep the extension together on narrow screens without changing the name.
  const split=name.lastIndexOf('_')+1
  $('restore-name').replaceChildren(name.slice(0,split),document.createElement('wbr'),name.slice(split))
 }
 function saveZip(){zip(prepared.files,references[family].target+'-restore-usb')}
 function report(message,n){
  $('restore-bar').hidden=n==null
  if(n!=null)$('restore-bar').value=n
  note('restore-status',message+(n==null?'…':' · '+n+'%')+' Keep USB-C connected.')
 }
 async function prepare(file,auto=false){
  if(!ready()||busy||backup.active||prepared||auto!==direct)return
  const id=revision,ref=references[family],selected=card
  if(auto)access.begin(selected)
  busy=true;gate()
  request=new AbortController()
  try{
   if(auto&&!await grant(destination(),true))await chooseFolder()
   note('restore-status',file?'Checking the file on this computer…':'Getting Kodak '+ref.target+' from GitHub and checking it…')
   const base=await readFirmware(family,file,request)
   if(id!==revision)return
   const kit={base,target:ref.target,...await cameraModule(ref.target)}
   if(id!==revision)return
   if(auto){
    if(!canCopy()||selected!==card)throw Error('The camera changed. Check the drive and try again.')
    const folder=destination()
    const result=await copyRestore(selected,folder,kit,{progress:report,signal:request.signal})
    prepared=result.bundle
    const saved='Backup verified in “'+folder.name+'” → “'+result.backup+'”. Both restore files match. '
    await access.finish(selected)
    note('restore-saved',saved+'You can safely eject the drive now.','success')
   }else{
    const bundle=await packRestore(kit)
    if(id!==revision)return
    prepared=bundle
    saveZip()
    note('restore-saved','Look in Downloads for Hackmera-'+ref.target+'-restore-usb.zip.','success')
   }
   original=base
   showFilename(prepared.name)
   note('restore-status','')
  }catch(e){
   if(id!==revision)return
   const message=auto&&!card?'Camera disconnected. Keep it off until you’ve checked the drive for a partial restore file.':
    e.name==='AbortError'?'Cancelled. No restore files were copied.':e.message
   note('restore-status',message,'caution')
  }finally{
   if(auto)access.end()
   if(id===revision){
    busy=false;request=null;$('restore-bar').hidden=true
    if(!card&&!prepared&&auto){direct=false;$('restore-confirm').checked=$('restore-ready').checked=false}
    gate()
    if(!$('page-restore').hidden)$(prepared?'restore-saved':'restore-status').scrollIntoView({block:'nearest'})
   }
  }
 }
 action('restore-direct',()=>prepare(null,true))
 action('restore-download',()=>prepare(null))
 action('restore-local',()=>pick('.bin,.dat',prepare))
 action('restore-repeat',saveZip)
 action('restore-archive',()=>download(original,'Kodak-'+references[family].target+'.bin','application/octet-stream'))
 action('restore-verify',async()=>{
  if(!prepared||busy||direct)return
  const id=revision
  busy=true;gate()
  try{
   const dir=await verificationFolder()
   if(id!==revision)return
   note('restore-check','Checking both copies…')
   await checkDestination(dir,prepared.name)
   const snapshot=await inspectCard(dir.entries)
   if(id!==revision)return
   if(mismatched(snapshot,family))throw Error('This card records a different camera version. Check which camera it belongs to.')
   await compareFiles(dir,Object.entries(prepared.files))
   if(id!==revision)return
   invalidCopy=false
   $('restore-copied').checked=true
   note('restore-check','Both files match the Kodak '+references[family].target+' restore package.','success')
  }catch(e){
   if(id===revision&&e.name!=='AbortError'){
    invalidCopy=true
    $('restore-copied').checked=false
    note('restore-check',e.message+' Keep the camera off and check the files again.','caution')
   }
  }finally{
   if(id===revision){busy=false;gate()}
  }
 })
 window.addEventListener('hashchange',()=>{if(location.hash==='#restore')gate()})
 load(null)
 if(location.hash==='#restore')try{
  const prev=JSON.parse(sessionStorage.getItem(sessionKey))
  if(prev&&['early','late'].includes(prev.family)&&typeof prev.direct==='boolean'){
   identify(prev.family,'resume')
   direct=prev.direct
   prepared={resumed:true}
   showFilename(restoreNames[references[family].target])
   $('restore-confirm').checked=$('restore-ready').checked=$('restore-copied').checked=true
   $('restore-restarted').checked=!!prev.started
   note('restore-saved',direct?'Hackmera verified both files earlier in this tab. Continue only with the same camera and card.':
    'You marked both files as copied earlier in this tab. Continue only with the same camera and card.')
   gate()
   $('restore-steps').querySelector('[aria-current]').scrollIntoView({block:'start'})
  }
 }catch{}
 return {load,get active(){return !!(busy||family||prepared||backup.active)}}
}
