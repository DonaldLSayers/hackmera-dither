import {inactiveFiles,verifyInstaller} from './kit.js'
import {verificationFolder} from './card.js'
import {mediaBackup} from './backup.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,copyFilename,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,el,icon,action,pick} from './ui.js'

export function installer(kit,zip){
 let card=null,family=null,manual=false,base=null,target=null
 let request=null,revision=0,staged=null,busy=false
 const backup=mediaBackup('install-backup',refresh)
 const steps=Array.from($('install-steps').children)
 const titles=['Connect the camera','Identify your sensor','Get Kodak firmware','Back up and charge','Copy and check files','Rename the update file','Start the update']
 function jump(i){
  steps[i].querySelector('h2').focus({preventScroll:true})
  steps[i].scrollIntoView({block:'start'})
 }
 for(const [i,title] of titles.entries()){
  const link=el('button',{textContent:title,title,onclick:()=>jump(i)})
  $('install-links').append(el('li',{},link))
 }
 const confirmed=()=>family&&(manual||$('original-photo').checked)
 const compatible=()=>confirmed()&&base&&references[family].target===target
 const ready=()=>compatible()&&$('confirm').checked
 const canCheck=()=>!!(ready()&&(staged||card?.staged))
 function currentStep(){
  if(!card&&!family&&$('family').hidden)return 1
  if(!confirmed())return 2
  if(!compatible())return 3
  if(!ready())return 4
  if(!$('update-name').textContent)return 5
  return $('renamed').checked?7:6
 }
 function refresh(){
  const waiting=busy||backup.active
  const n=currentStep()
  const verified=n>=6
  if($('wizard').dataset.step!==String(n)){
   $('wizard').dataset.step=n
   $('step-count').textContent='Step '+n+' of '+steps.length
   progress('install-steps',n)
   progress('install-links',n)
  }
  $('manual').hidden=n>1
  for(const id of ['manual','manual-sensor','check-jpeg','choose-card'])$(id).disabled=waiting
  $('original-photo').disabled=waiting||$('original-label').hidden
  $('original-hint').textContent=$('original-photo').checked?
   'Confirmed · Step 3 unlocked':'Required · Tick this box to continue to step 3'
  $('photo-reminder').hidden=$('original-label').hidden||$('original-photo').checked
  $('get-reference').disabled=$('base').disabled=waiting||!confirmed()
  backup.disabled=busy||!compatible()
  $('confirm').disabled=waiting||!compatible()
  $('stage').disabled=waiting||!ready()
  $('verify-stage').disabled=waiting||!canCheck()
  $('copy-name').disabled=$('renamed').disabled=waiting||!verified
  $('finish-card').disabled=waiting||n!==7
  $('name-placeholder').hidden=verified
  $('update-name').hidden=!verified
  $('activate-update').classList.toggle('verified',verified)
  for(const [id,done] of [['choose-card',n>1],['get-reference',n>3],['stage',canCheck()],['verify-stage',verified]]){
   $(id).className=done?'secondary':'primary'
  }
 }
 function showFiles(files){
  // The illustration is an example until we have the exact ZIP contents.
  const names=files?Object.keys(files):['HACK.BIN','HACKMERA.DAT','HMXFER.DAT']
  $('copy-count').textContent=files?'all '+names.length+' files inside':'all the files inside'
  $('drive-files').replaceChildren(
   ...Array.from($('drive-before').children,node=>node.cloneNode(true)),
   ...names.map(name=>el('li',{className:'added'},icon('File'),el('code',{},name),el('span',{},'New'))))
 }
 function clearVerification(){
  $('update-name').textContent=''
  $('renamed').checked=false
  note('transfer-status','')
  note('finish-status','')
 }
 function clearTransfer(){
  staged=null
  $('stage-label').textContent='Download installer ZIP'
  note('zip-status','')
  showFiles(null)
  clearVerification()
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
    'SP140A uses v008, even if your camera came with v006. We’ve tested installation and recovery on one camera.':
    'OV9732 uses v012. This version has only been tested in simulation. It uses standard JPEG capture without RAW, extra detail or the USB shot.'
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
  backup.load(next)
  $('choose-card').querySelector('span').textContent=next?'Choose another card':'Connect camera'
  $('old-files').hidden=!next?.modified
  $('install-guide').hidden=document.querySelector('.install-heading').hidden=!!next?.installed
  $('installed').hidden=!next?.installed
  note('connection-status',next?(next.staged?
   'An unfinished copy is on the card. Repeat the checks with the same settings, then check that copy in step 5.':
   next.warning||'Card connected. Continue with the camera check below.'):'',next?.warning?'caution':'success')
  identify(next?.family||null,next?.sample)
  if(next?.installed){
   $('installed-info').textContent='The card records a successful startup of Hackmera '+next.version+' on '+next.target+' ('+references[next.target==='v008'?'early':'late'].sensor+').'
   $('cleanup').hidden=!next.pending
   $('update-card').disabled=next.pending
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
 $('renamed').onchange=()=>{note('finish-status','');refresh()}
 function choosePhoto(){
  const id=revision
  pick('.jpg,.jpeg',async file=>{
   let result
   try{result=await checkPhoto(file)}
   catch{
    if(id!==revision)return
    identify(null,file)
    note('family','Couldn’t read this photo. Check the connection or choose a saved original JPEG.','caution')
    jump(1)
    return
   }
   if(id!==revision)return
   identify(result,file)
   jump(1)
  })
 }
 action('manual',choosePhoto)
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
 action('stage',async()=>{
  if(!ready()||busy||backup.active)return
  const id=revision
  clearTransfer()
  busy=true;refresh()
  note('zip-status','Preparing the installer on this computer…')
  try{
   const {install}=await kit(target,base)
   if(id!==revision)return
   const files=inactiveFiles(install)
   const label=target+'-installer-usb'
   zip(files,label)
   staged=install
   showFiles(files)
   $('stage-label').textContent='Download installer ZIP again'
   note('zip-status','Installer ready · Hackmera-'+label+'.zip','success')
  }catch(e){
   if(id===revision)note('zip-status','No update started. '+e.message,'caution')
  }finally{
   if(id===revision){
    busy=false;refresh()
    $('zip-status').scrollIntoView({block:'nearest'})
   }
  }
 })
 action('verify-stage',async()=>{
  if(!canCheck()||busy||backup.active)return
  const id=revision
  clearVerification()
  busy=true;refresh()
  try{
   const dir=await verificationFolder()
   if(id!==revision)return
   note('transfer-status','Comparing the saved files with your installer…')
   const install=staged||(await kit(target,base)).install
   const name=await verifyInstaller(dir,install)
   if(id!==revision)return
   staged=install
   showFiles(inactiveFiles(install))
   $('update-name').textContent=name
   note('transfer-status','All '+Object.keys(install).length+' files match. You can now rename the update file.','success')
  }catch(e){
   if(id===revision&&e.name!=='AbortError')note('transfer-status','Check failed. '+e.message+' Leave HMXFER.DAT unchanged. Check the folder layout and try again.','caution')
  }finally{
   if(id===revision){
    busy=false;refresh()
    if(!$('transfer-status').hidden){
     const result=$('update-name').hidden?'transfer-status':'activate-update'
     $(result).scrollIntoView({block:'nearest'})
    }
   }
  }
 })
 action('copy-name',()=>copyFilename('update-name'))
 return {load,get target(){return target}}
}
