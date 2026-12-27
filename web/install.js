import {copyInstaller,directIssue} from './install-transfer.js'
import {grant} from './maintenance.js'
import {mediaBackup} from './backup.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,el,icon,action,pick} from './ui.js'

export function installer(kit,zip,firstBoot,access){
 let card=null,family=null,manual=false,base=null,target=null
 let useZip=false,request=null,revision=0,prepared=false,busy=false
 const backup=mediaBackup('install-backup',refresh)
 const steps=Array.from($('install-steps').children)
 function focusPhotoCheck(){
  const step=$('step-1')
  step.querySelector('h2').focus({preventScroll:true})
  step.scrollIntoView({block:'start'})
 }
 const confirmed=()=>!card?.restore&&family&&(manual||$('original-photo').checked)
 const compatible=()=>confirmed()&&base&&references[family].target===target
 const ready=()=>compatible()&&$('confirm').checked
 function currentStep(){
  if(!card&&!family&&$('family').hidden)return 1
  if(!confirmed())return 2
  if(!compatible())return 3
  if(!ready())return 4
  return prepared?6:5
 }
 const issueForDrive=()=>!card&&!family?'':directIssue(card,family&&references[family].target)
 function refresh(){
  const issue=issueForDrive()
  const direct=!issue&&!useZip
  const copied=direct&&prepared
  $('install-method').hidden=!!issue||prepared
  $('install-auto').setAttribute('aria-pressed',String(direct))
  $('install-zip').setAttribute('aria-pressed',String(!direct))
  $('install-auto').disabled=$('install-zip').disabled=busy||backup.active
  $('install-help').hidden=prepared
  const drive=card?.dir?.name?'“'+card.dir.name+'”':'the camera drive'
  $('install-help').textContent=direct?
   'Keep USB-C connected. If Chrome asks, allow changes to '+drive+'. Hackmera will copy the installer and check each file.'+
   (card?.modified?' Previous settings and startup files will be saved in a separate folder on the card.':''):
   issue||'Download the installer and copy it to the camera yourself. Chrome won’t need permission to edit the drive.'
  $('install-direct').hidden=!direct||copied
  $('stage').hidden=$('extract-zip').hidden=$('manual-copy').hidden=$('copy-retry').hidden=direct
  $('install-start').textContent=direct?'Start the update':'Copy the files and start the update'
  $('unplug-install').hidden=direct&&!copied
  $('install-hold').hidden=!direct||copied
  const waiting=busy||backup.active||copied
  const n=currentStep()
  if($('wizard').dataset.step!==String(n)){
   $('wizard').dataset.step=n
   $('step-count').textContent='Step '+n+' of '+steps.length
   progress('install-steps',n)
  }
  for(const id of ['manual-sensor','check-jpeg','choose-card','open-once'])$(id).disabled=waiting
  $('original-photo').disabled=waiting||$('original-label').hidden
  $('photo-reminder').hidden=$('original-label').hidden||$('original-photo').checked
  $('get-reference').disabled=$('base').disabled=waiting||!confirmed()
  backup.disabled=busy||copied||!compatible()
  $('confirm').disabled=waiting||!compatible()
  $('stage').disabled=direct||waiting||!ready()
  $('install-direct').disabled=!direct||waiting||!ready()
  for(const [id,done] of [['choose-card',n>1],['get-reference',n>3],['stage',prepared]]){
   $(id).className=done?'secondary':'primary'
  }
 }
 function showFiles(files){
  // The illustration is an example until we have the exact ZIP contents.
  const names=files?Object.keys(files):['HACK.BIN','HACKMERA.DAT','JH_….bin']
  $('copy-count').textContent=files?'all '+names.length+' files inside':'all the files inside'
  $('drive-files').replaceChildren(
   ...Array.from($('drive-before').children,node=>node.cloneNode(true)),
   ...names.map(name=>el('li',{className:'added'},icon('File'),el('code',{},name),el('span',{},'New'))))
 }
 function clearTransfer(){
  firstBoot.stop()
  prepared=false
  $('stage-label').textContent='Download installer ZIP'
  note('zip-status','')
  showFiles(null)
 }
 function forgetFile(){
  revision++
  request?.abort()
  request=null
  busy=false
  base=target=null
  $('confirm').checked=false
  note('build-id','')
  clearTransfer()
  const ref=confirmed()&&references[family]
  $('build-help').hidden=$('reference').hidden=!ref
  $('fetch-label').textContent=ref?'Get '+ref.target+' from GitHub · '+(ref.size/1048576).toFixed(1)+' MiB':'Download Kodak firmware'
  if(ref){
   $('reference').href=source(ref)
   $('build-help').className=family==='early'?'fineprint':'safety'
   $('build-help').textContent=family==='early'?
    'SP140A uses v008, even if your camera came with v006. We’ve tested installation on three cameras and restored Kodak software on one of them.':
    'OV9732 uses v012. This version has only been tested in simulation. It uses standard JPEG capture without RAW or extra detail.'
  }else $('reference').removeAttribute('href')
  refresh()
 }
 function identify(result,file){
  family=result
  manual=!!result&&!file
  if(!card){
   $('old-files').hidden=!result
   note('connection-status',file||manual?'You can connect the camera with USB-C when you’re ready to copy the installer.':'')
  }
  $('original-label').hidden=!family||manual
  $('original-photo').checked=false
  $('check-jpeg').querySelector('span').textContent=file?'Choose another JPEG':'Choose an original JPEG'
  if(manual)note('family',references[family].sensor+' selected manually. Only continue if you have independently confirmed this sensor.','caution')
  else if(file)note('family','Checked '+file.name+' on this computer. '+(result==='early'?
   'The photo matches SP140A (v006 or v008).':
   'No reliable sensor match. Try another original JPEG. A missing match does not prove this is an OV9732.'),result?'success':'caution')
  else note('family',card?'Choose an unedited Kodak JPEG from this camera or from a backup.':'','caution')
  forgetFile()
 }
 function load(next){
  card=next
  useZip=false
  backup.load(next)
  $('choose-card').querySelector('span').textContent=next?'Choose another card':'Connect camera'
  $('old-files').hidden=!next?.modified
  $('open-restore').hidden=!next?.restore
  $('install-guide').hidden=document.querySelector('.install-heading').hidden=!!next?.installed
  $('installed').hidden=!next?.installed
  note('connection-status',next?(next.warning||'Card connected. Continue with the camera check below.'):'',next?.warning?'caution':'success')
  identify(next?.family||null,next?.sample)
  if(next?.installed){
   $('installed-info').textContent='The card records a successful startup of Hackmera '+next.version+' on '+next.target+' ('+references[next.target==='v008'?'early':'late'].sensor+').'
   $('cleanup').hidden=$('refresh-installed').hidden=!next.pending
   $('update-card').hidden=$('update-card').disabled=next.pending
   if(!$('page-install').hidden)focusTitle($('installed').querySelector('h1'))
  }
 }
 load(null)
 $('original-photo').onchange=forgetFile
 action('photo-reminder',()=>{
  $('original-photo').focus({preventScroll:true})
  $('original-label').scrollIntoView({block:'center'})
 })
 $('confirm').onchange=()=>{clearTransfer();refresh()}
 function choosePhoto(){
  const id=revision
  pick('.jpg,.jpeg',async file=>{
   let result
   try{result=await checkPhoto(file)}
   catch{
    if(id!==revision)return
    identify(null,file)
    note('family','Couldn’t read this photo. Check the connection or choose a saved original JPEG.','caution')
    focusPhotoCheck()
    return
   }
   if(id!==revision)return
   identify(result,file)
   focusPhotoCheck()
  })
 }
 action('check-jpeg',choosePhoto)
 action('manual-sensor',()=>chooseSensor(type=>identify(type)))
 async function readBase(file){
  if(!confirmed()||busy||backup.active)return
  forgetFile()
  const ref=references[family],id=revision
  const controller=request=new AbortController()
  busy=true;refresh()
  note('build-id',file?'Checking the file on this computer…':'Getting '+ref.target+' from GitHub and checking the download…')
  try{
   const data=await readFirmware(family,file,controller)
   if(id!==revision)return
   base=data;target=ref.target
   note('build-id','Verified '+target+' for '+ref.sensor+'. The file is ready to use.','success')
  }catch(e){
   if(id===revision)note('build-id',e.message,'caution')
  }finally{
   if(id===revision){
    request=null;busy=false;refresh()
    $('build-id').scrollIntoView({block:'nearest'})
   }
  }
 }
 action('get-reference',()=>readBase(null))
 action('base',()=>pick('.bin',readBase))
 function switchMethod(zip){
  if(busy||backup.active||prepared)return
  useZip=zip
  clearTransfer();refresh()
 }
 action('install-auto',()=>switchMethod(false))
 action('install-zip',()=>switchMethod(true))
 async function prepare(direct){
  if(!ready()||busy||backup.active||direct!==(!issueForDrive()&&!useZip)||direct&&prepared)return
  const id=revision,selected=card
  if(direct)access.begin(selected,'install')
  clearTransfer()
  busy=true;refresh()
  const status=message=>note('zip-status',message)
  try{
   if(direct){
    status('Waiting for permission to copy files to the camera…')
    if(!await grant(selected.dir,true))throw new DOMException('Write access denied','NotAllowedError')
   }
   status('Preparing the installer on this computer…')
   const bundle=await kit(target,base)
   if(id!==revision)return
   const {install,release}=bundle
   if(direct){
    const folder=await copyInstaller(selected,target,bundle,status)
    note('zip-status','Copied and verified all '+Object.keys(install).length+' files.'+(folder?' Previous Hackmera files are in '+folder+' on the card.':''),'success')
   }else{
    const label=target+'-installer'
    zip(install,label)
    showFiles(install)
    $('stage-label').textContent='Download installer ZIP again'
    note('zip-status','Installer ready · Hackmera-'+label+'.zip','success')
   }
   prepared=true
   firstBoot.start(direct?{...selected,report:''}:selected,install,release)
  }catch(e){
   if(id!==revision)return
   if(direct&&['NotAllowedError','SecurityError','AbortError','NoModificationAllowedError'].includes(e.name)){
    useZip=true
    note('zip-status','Chrome couldn’t write to the camera. You can use the ZIP now or choose Direct transfer to try again.','caution')
   }else if(direct&&['NotFoundError','NotReadableError','InvalidStateError'].includes(e.name)){
    note('zip-status','The camera drive is unavailable. Check the USB-C connection and choose the drive again in step 1.','caution')
   }else if(direct&&e.name==='QuotaExceededError'){
    note('zip-status','The camera drive is full. Make space on the card before trying again.','caution')
   }else note('zip-status',e.message,'caution')
  }finally{
   if(direct)access.end()
   if(id===revision){
    busy=false;refresh()
    if(direct&&prepared){
     $('install-start').focus({preventScroll:true})
     $('step-4').scrollIntoView({block:'start'})
    }else $(prepared?'extract-zip':'step-4').scrollIntoView({block:'nearest'})
   }
  }
 }
 action('stage',()=>prepare(false))
 action('install-direct',()=>prepare(true))
 return {load,get target(){return target}}
}
