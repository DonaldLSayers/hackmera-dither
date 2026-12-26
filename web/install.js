import {mediaBackup} from './backup.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,el,icon,action,pick} from './ui.js'

export function installer(kit,zip,firstBoot){
 let card=null,family=null,manual=false,base=null,target=null
 let request=null,revision=0,prepared=false,busy=false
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
 function refresh(){
  const waiting=busy||backup.active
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
  backup.disabled=busy||!compatible()
  $('confirm').disabled=waiting||!compatible()
  $('stage').disabled=waiting||!ready()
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
 action('stage',async()=>{
  if(!ready()||busy||backup.active)return
  const id=revision
  clearTransfer()
  busy=true;refresh()
  note('zip-status','Preparing the installer on this computer…')
  try{
   const {install,release}=await kit(target,base)
   if(id!==revision)return
   const label=target+'-installer'
   zip(install,label)
   prepared=true
   showFiles(install)
   firstBoot.start(card,install,release)
   $('stage-label').textContent='Download installer ZIP again'
   note('zip-status','Installer ready · Hackmera-'+label+'.zip','success')
  }catch(e){
   if(id===revision)note('zip-status','No update started. '+e.message,'caution')
  }finally{
   if(id===revision){
    busy=false;refresh()
    $(prepared?'extract-zip':'zip-status').scrollIntoView({block:'nearest'})
   }
  }
 })
 return {load,get target(){return target}}
}
