import {checkDestination,compareFiles,packRestore,restoreNames} from './kit.js'
import {inspectCard,readDirectory,verificationFolder} from './card.js'
import {copyRestore,grant,clearRestore} from './maintenance.js'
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
 let direct=false,invalidCopy=false
 const linked=()=>!!card&&access.linked(card)
 const canCopy=()=>linked()&&!card.pending&&!card.staged
 const checked=id=>$(id).checked
 const confirmed=()=>family&&checked('restore-confirm')
 const ready=()=>confirmed()&&checked('restore-ready')
 const intro=$('restore-intro').textContent
 const sessionKey='hackmera.restore-steps'
 function recoveryNotice(next){
  const issue=next?.restore
  $('restore-stock-confirm').checked=false
  $('restore-remove-pair').disabled=true
  $('restore-cleanup').hidden=issue?.state!=='present'||next.warning!==issue.message
  $('restore-interrupted').hidden=!issue
  note('restore-repair-status','')
  if(!issue)return
  try{sessionStorage.removeItem(sessionKey)}catch{}
  $('restore-issue-title').textContent=issue.state==='present'?'Kodak restore files found':'Restore needs attention'
  $('restore-issue').textContent=next.warning
  $('restore-existing').textContent=issue.name
  $('restore-remove-empty').hidden=$('restore-remove-info').hidden=issue.state!=='empty'||next.warning!==issue.message
 }
 function identification(){
  const known=linked()&&!!family
  $('restore-intro').hidden=!!prepared||known
  $('restore-intro').textContent=linked()?'Choose an original Kodak JPEG from this camera or confirm its sensor independently.':intro
  $('restore-change').hidden=!!prepared||!known
  $('restore-options').hidden=!!prepared||known&&$('restore-change').getAttribute('aria-expanded')!=='true'
  $('restore-link').hidden=linked()||!window.showDirectoryPicker
  $('restore-connect').hidden=linked()
  $('restore-fallback').hidden=!card||canCopy()||!!prepared||!!card.restore
  $('restore-fallback').textContent=card?.pending||card?.staged?
   'This card already has an update file. Move it off the card before copying the two files from the ZIP.':
   'This drive is open for reading. Use the ZIP below or link the camera for direct transfer.'
 }
 function gate(){
  const copied=prepared&&(direct||checked('restore-copied'))&&!invalidCopy
  const started=copied&&checked('restore-restarted')
  const stock=started&&checked('restore-done')
  const complete=stock&&prepared.cleaned
  progress('restore-steps',complete?7:stock?6:started?5:copied?4:ready()?3:confirmed()?2:1)
  for(const id of ['restore-confirm','restore-change','restore-jpeg','restore-manual','restore-link','restore-connect','restore-auto','restore-zip'])
   $(id).disabled=busy||!!prepared
  $('restore-ready').disabled=busy||!!prepared||!confirmed()
  $('restore-method').hidden=!canCopy()||!!prepared
  $('restore-auto').setAttribute('aria-pressed',String(direct))
  $('restore-zip').setAttribute('aria-pressed',String(!direct))
  identification()
  const version=family?'Kodak '+references[family].target:'the matching Kodak software'
  $('restore-explain').textContent=direct?
   'Keep USB-C connected while Hackmera downloads '+version+' from GitHub and checks both files on your card.':
   'Hackmera will download '+version+' from GitHub and prepare a ZIP. Save it on your computer, then copy the two files inside to the camera drive.'
  $('restore-explain').hidden=!!prepared
  $('restore-direct').hidden=!direct||!!prepared
  $('restore-download').hidden=direct||!!prepared
  $('restore-origin').hidden=!family||!!prepared
  $('restore-direct').disabled=busy||!ready()||!canCopy()||!direct
  $('restore-download').disabled=busy||!ready()||direct
  $('restore-copy').hidden=!prepared
  $('restore-instructions').hidden=$('restore-manual-check').hidden=$('restore-repeat').hidden=direct||!!prepared?.resumed
  $('restore-downloads').hidden=!!prepared?.resumed
  $('restore-switch').hidden=!direct||busy||!!prepared||!$('restore-status').classList.contains('caution')
  $('restore-again').disabled=busy
  $('restore-verify').disabled=busy||!!started
  $('restore-copied').disabled=busy||invalidCopy||!!started
  $('restore-remove-empty').disabled=$('restore-stock-confirm').disabled=busy
  $('restore-remove-pair').disabled=busy||!checked('restore-stock-confirm')
  $('restore-diagnose').disabled=busy
  $('restore-restarted').disabled=busy||!copied||!!complete
  $('restore-done').disabled=busy||!started||!!complete
  if(!copied)$('restore-restarted').checked=false
  if(!started)$('restore-done').checked=false
  $('restore-unplug').hidden=busy||!copied||!!started
  $('restore-reader').hidden=direct
  $('restore-last-intro').hidden=!!complete
  $('restore-last-files').hidden=!stock||!!complete
  $('restore-final-remove').hidden=!direct||!prepared?.link
  $('restore-final-remove').disabled=busy||!stock||!!complete||!direct||!prepared?.link
  $('restore-final-manual').disabled=busy||!stock||!!complete
  if(!stock)note('restore-result','')
  // A refresh after copying must keep the camera instructions. Never
  // persist permission to copy, a drive handle, photo data or firmware.
  if(prepared)try{
   if(copied&&(!busy||stock)&&!complete)sessionStorage.setItem(sessionKey,JSON.stringify({family,direct,started:!!started,stock:!!stock,link:prepared.link}))
   else sessionStorage.removeItem(sessionKey)
  }catch{}
 }
 function reset(){
  revision++
  request?.abort()
  if(prepared)try{sessionStorage.removeItem(sessionKey)}catch{}
  request=family=prepared=original=null
  busy=invalidCopy=false
  direct=canCopy()
  $('restore-name').textContent=$('restore-delete-name').textContent=''
  $('restore-change').setAttribute('aria-expanded','false')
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
  recoveryNotice(next)
  if(!next&&prepared)return // Keep the remaining steps visible after unplugging.
  if(!next&&busy&&direct){
   request?.abort()
   return
  }
  if(next?.installed)identify(next.target==='v008'?'early':'late','card')
  else if(next?.sample&&next.family)identify(next.family,'photo',next.sample.name)
  else if(next)identify(null,'card')
  else reset()
 }
 $('restore-stock-confirm').onchange=gate
 async function removeFiles(completed){
  if(busy||!card?.restore||completed&&!checked('restore-stock-confirm'))return
  const selected=card
  busy=true;gate()
  try{
   const dir=selected.dir&&await grant(selected.dir,true)?selected.dir:
    await window.showDirectoryPicker({id:'hackmera-drive',mode:'readwrite'})
   if(selected!==card||!await grant(dir))throw Error('Choose the same drive and allow Chrome to edit its files.')
   const next=await clearRestore(selected,dir,completed)
   access.refresh(selected,next)
   const message=completed?'Both restore files removed. Your photos are unchanged.':
    'Empty file removed. '+(next.installed?'Link this camera to retry direct transfer.':'Confirm the sensor with an original Kodak photo, then copy both files from a new restore ZIP.')
   note('restore-repair-status',message,'success')
  }catch(e){
   if(e.name!=='AbortError')note('restore-repair-status',e.message,'caution')
  }finally{busy=false;gate()}
 }
 action('restore-remove-empty',()=>removeFiles(false))
 action('restore-remove-pair',()=>removeFiles(true))
 function finishCleanup(message){
  prepared.cleaned=true
  prepared.dir=null
  note('restore-result',message,'success')
  gate()
 }
 action('restore-final-manual',()=>{
  if(!$('restore-final-manual').disabled)finishCleanup('Restore complete. You confirmed both files were removed.')
 })
 action('restore-final-remove',async()=>{
  if($('restore-final-remove').disabled)return
  const id=revision,expected=prepared
  busy=true;gate()
  note('restore-result','Checking the camera and both restore files…')
  try{
   const dir=expected.dir&&await grant(expected.dir,true)?expected.dir:
    await window.showDirectoryPicker({id:'hackmera-drive',mode:'readwrite'})
   if(id!==revision)return
   if(!await grant(dir))throw Error('Choose the camera drive and allow Chrome to edit its files.')
   const current=await readDirectory(dir)
   if(id!==revision)return
   if(current.link!==expected.link)throw Error('Choose the same card you used for this restore. Nothing was removed.')
   if(current.restore?.state!=='present'||current.restore.name.toLowerCase()!==expected.name.toLowerCase()||current.warning!==current.restore.message)
    throw Error('The two restore files don’t match this restore. Check the camera drive. Nothing was removed.')
   await clearRestore(current,dir,true)
   if(id===revision)finishCleanup('Restore complete. Both restore files were removed. Your photos and videos are unchanged.')
  }catch(e){
   if(id!==revision)return
   expected.dir=null
   note('restore-result',e.name==='AbortError'?'':e.name==='NotFoundError'?'Plug the camera back in and choose its drive.':e.message,'caution')
  }finally{
   if(id===revision){busy=false;gate()}
  }
 })
 action('restore-diagnose',async()=>{
  await connect('restore')
  focusTitle($('restore-wizard').querySelector('h1'))
 })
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
 for(const id of ['restore-ready','restore-copied','restore-restarted'])$(id).onchange=gate
 $('restore-done').onchange=()=>{
  gate()
  if(checked('restore-done'))$('restore-last').scrollIntoView({block:'nearest'})
 }
 function method(auto){
  if(auto===direct||busy||prepared||!canCopy())return
  direct=auto
  note('restore-status','')
  gate()
 }
 action('restore-auto',()=>method(true))
 action('restore-zip',()=>method(false))
 action('restore-switch',()=>{
  method(false)
  $('restore-download').focus({preventScroll:true})
  $('restore-transfer').scrollIntoView({block:'start'})
 })
 function showFilename(name){
  // Keep the extension together on narrow screens without changing the name.
  const split=name.lastIndexOf('_')+1
  for(const id of ['restore-name','restore-delete-name'])$(id).replaceChildren(name.slice(0,split),document.createElement('wbr'),name.slice(split))
 }
 function saveZip(){zip(prepared.files,references[family].target+'-restore-usb')}
 function report(message){
  note('restore-status',message+'… Keep USB-C connected.')
 }
 async function prepare(auto){
  if(!ready()||busy||prepared||auto!==direct)return
  const id=revision,ref=references[family],selected=card
  if(auto)access.begin(selected)
  busy=true;gate()
  request=new AbortController()
  try{
   note('restore-status','Getting Kodak '+ref.target+' from GitHub and checking it…')
   const base=await readFirmware(family,null,request)
   if(id!==revision)return
   const kit={base,target:ref.target,...await cameraModule(ref.target)}
   if(id!==revision)return
   if(auto){
    if(!canCopy()||selected!==card)throw Error('The camera changed. Check the drive and try again.')
    prepared=await copyRestore(selected,kit,{progress:report,signal:request.signal})
    // Keep the existing handle in this tab only. A remounted folder can
    // point to a different card, so match the card ID again before cleanup.
    prepared.dir=selected.dir
    prepared.link=selected.link
    await access.finish(selected)
    note('restore-saved','Kodak '+ref.target+' copied. Both files were verified and the camera was unlinked.','success')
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
    e.name==='AbortError'?'Transfer interrupted. Keep the camera off and check the drive before trying again.':e.message
   note('restore-status',message,'caution')
  }finally{
   if(auto)access.end()
   if(id===revision){
    busy=false;request=null
    if(!card&&!prepared&&auto){direct=false;$('restore-confirm').checked=$('restore-ready').checked=false}
    gate()
    if(!$('page-restore').hidden){
     if(auto&&prepared){
      $('restore-start').querySelector('h2').focus({preventScroll:true})
      $('restore-start').scrollIntoView({block:'start'})
     }else $(prepared?'restore-saved':'restore-status').scrollIntoView({block:'nearest'})
    }
   }
  }
 }
 action('restore-direct',()=>prepare(true))
 action('restore-download',()=>prepare(false))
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
  if(prev&&['early','late'].includes(prev.family)&&typeof prev.direct==='boolean'&&typeof prev.started==='boolean'){
   identify(prev.family,'resume')
   direct=prev.direct
   prepared={resumed:true,name:restoreNames[references[family].target],link:prev.link}
   showFilename(prepared.name)
   $('restore-confirm').checked=$('restore-ready').checked=$('restore-copied').checked=true
   $('restore-restarted').checked=prev.started
   $('restore-done').checked=prev.stock===true
   note('restore-saved',direct?'Hackmera verified both files earlier in this tab. Continue only with the same camera and card.':
    'You marked both files as copied earlier in this tab. Continue only with the same camera and card.')
   gate()
   $('restore-steps').querySelector('[aria-current]').scrollIntoView({block:'start'})
  }
 }catch{}
 return {load,get active(){return !!(busy||family||prepared)}}
}
