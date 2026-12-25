import {identifyJPEG,classify,stageCard,verifyReader,inactiveFiles} from './kit.js'
import {preferFileInput,verificationFolder} from './card.js'
import {references,source,fetchReference} from './reference.js'
import {$,el,action,button,dialog,close,pick,folder,bytes,toast} from './ui.js'

export function installer(kit,zip){
 let card=null,step=0,family=null,manual=false,base=null,target=null,recovered=false
 let request=null,revision=0,staged=null,reader=null,copyManually=false
 const directText=$('install-method').textContent
 function setTransferMode(useFiles){
  copyManually=useFiles
  $('install-method').textContent=useFiles?
   'Download the inactive ZIP and extract it on your computer. You’ll copy the files yourself, then select the camera folder to verify them. Keep one photo in DCIM so Chrome can see the folder.':directText
  $('stage-label').textContent=useFiles?'Download inactive ZIP':'Copy inactive files'
  $('switch-transfer').textContent=useFiles?'Try direct access instead':'Chrome blocked the folder? Download a ZIP instead'
 }
 action('switch-transfer',()=>setTransferMode(!copyManually))
 const confirmed=()=>family&&(manual||$('original-photo').checked)
 const compatible=()=>confirmed()&&base&&references[family].target===target
 const ready=()=>compatible()&&$('confirm').checked&&recovered
 function note(id,message,kind=''){
  const output=$(id)
  output.textContent=message
  output.hidden=!message
  output.className=kind
 }
 function showStep(n){
  step=n
  const guided=n>=1&&n<=5
  for(let i=0;i<=6;i++)$('step-'+i).hidden=n!==i
  $('wizard').classList.toggle('welcome',n===0)
  $('step-nav').hidden=!guided
  $('step-count').textContent='Step '+n+' of 5'
  for(const [i,item] of Array.from($('progress').children).entries()){
   item.classList.toggle('complete',i+1<n)
   if(n===i+1)item.setAttribute('aria-current','step')
   else item.removeAttribute('aria-current')
  }
  $('restore-guide').open=false
  $('compatibility').hidden=n!==0&&n!==1
  $('compatibility').open=false
  if(n===2){
   const ref=references[family]
   $('build-title').textContent=ref.target+' for the '+ref.sensor+' sensor'
   $('build-help').textContent=family==='early'?
    'We use v008 for this sensor, even if your camera came with v006. The two versions produce the same photo header. We’ve tested installation and recovery on one camera.':
    'Experimental. Installation and recovery have passed simulation only. This version uses standard JPEG capture. RAW, extra detail and the USB shot will be off.'
   $('fetch-label').textContent='Get '+ref.target+' from GitHub · '+(ref.size/1048576).toFixed(1)+' MiB'
   $('reference').href=source(ref)
  }
  if(n===3)$('restore-explainer').textContent='This ZIP restores Kodak '+target+' for '+references[family].sensor+' cameras. It may differ from the version your camera shipped with.'
  if(!$('page-install').hidden){
   const title=$('step-'+n).querySelector('h1')
   title.tabIndex=-1
   title.focus({preventScroll:true})
   window.scrollTo(0,0)
  }
 }
 function gate(){
  $('next-family').disabled=!confirmed()
  $('next-base').disabled=$('confirm').disabled=!compatible()
  $('recovery').disabled=!compatible()||!$('confirm').checked
  $('next-recovery').disabled=$('package').disabled=$('stage').disabled=!ready()
  $('next-base').className=compatible()?'primary':'secondary'
  $('get-reference').className=compatible()?'secondary':'primary'
  $('next-recovery').className=recovered?'primary':'secondary'
  $('recovery').className=recovered?'secondary':'primary'
 }
 function clearTransfer(){
  recovered=false
  staged=reader=null
  $('transfer-guide').hidden=$('copy-steps').hidden=true
  $('verify-label').textContent='Already copied the files? Verify again'
  $('verify-stage').disabled=false
  $('reader-guide').open=false
  for(const id of ['package-status','transfer-status','reader-status'])note(id,'')
  $('update-name').textContent=''
 }
 function forgetFile(){
  revision++
  request?.abort()
  request=null
  base=target=null
  $('get-reference').disabled=$('base').disabled=false
  $('confirm').checked=false
  note('build-id','')
  clearTransfer()
  gate()
 }
 function reset(){
  family=null;manual=false
  $('original-label').hidden=true
  $('original-photo').checked=false
  $('check-jpeg').textContent='Choose an original JPEG'
  note('family','')
  forgetFile()
 }
 function identify(f,result){
  reset()
  family=result
  const info='Checked '+f.name+' on this device. '
  note('family',info+(result==='early'?
   'The header matches SP140A (v006 or v008). Confirm where this photo came from below.':
   'No reliable sensor match. Try another original JPEG. A missing match does not prove this is an OV9732.'),result?'success':'caution')
  $('check-jpeg').textContent='Choose another JPEG'
  $('original-label').hidden=!family
  gate()
 }
 function load(next){
  card=next
  setTransferMode(next?!next.dir:preferFileInput())
  reset()
  if(next?.installed){
   $('installed-info').textContent='The card records a successful startup of Hackmera '+next.version+' on '+next.target+' ('+references[next.target==='v008'?'early':'late'].sensor+').'
   $('cleanup').hidden=!next.pending
   $('update-card').disabled=next.pending
   showStep(6)
  }else if(next){
   if(next.warning)note('family',next.warning,'caution')
   else if(next.sample)identify(next.sample,next.family)
   else note('family','No original JPEG found. Choose an unedited photo from this camera.','caution')
   showStep(1)
  }else showStep(0)
 }
 load(null)
 $('original-photo').onchange=forgetFile
 $('confirm').onchange=()=>{revision++;clearTransfer();gate()}
 action('manual',()=>{reset();showStep(1)})
 action('reinstall',()=>dialog('Installing again',
  el('p',{},'For settings or film simulations, use Sync to card. To reinstall the camera software, first restore Kodak firmware. The installed loader only accepts a matching recovery file.'),
  button('Show recovery steps',()=>{close();$('restore-guide').open=true;$('restore-guide').scrollIntoView()})))
 action('back',()=>{
  if(step===2)forgetFile()
  showStep(step===1&&card?.installed?6:step-1)
 })
 action('next-family',()=>{if(confirmed())showStep(2)})
 action('next-base',()=>{if(compatible())showStep(3)})
 action('next-recovery',()=>{if(ready())showStep(4)})
 action('check-jpeg',()=>pick('.jpg,.jpeg',async f=>{
  const id=revision
  const result=await identifyJPEG(await bytes(f.slice(0,1424)))
  if(id===revision&&step===1)identify(f,result)
 }))
 action('manual-sensor',()=>{
  const choose=type=>{
   reset();manual=true;family=type
   note('family',references[type].sensor+' selected manually. Only continue if you have independently confirmed this sensor.','caution')
   gate();close()
  }
  dialog('Only select a known sensor',el('p',{},'Use an independent sensor identification or a verified copy of your own camera’s firmware. A failed photo check is inconclusive. Guessing can make the camera unusable.'),
   button('SP140A · early',()=>choose('early')),button('OV9732 · later',()=>choose('late')),button('Cancel',close))
 })
 async function readBase(file){
  if(step!==2||!confirmed())return
  forgetFile()
  const ref=references[family],id=revision
  const controller=request=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30000)
  $('get-reference').disabled=$('base').disabled=true
  note('build-id',file?'Checking the file on this device…':'Getting '+ref.target+' from GitHub and checking the download…')
  try{
   if(file&&file.size>2097152)throw Error('This file is too large to be a Charmera firmware image.')
   const data=file?await bytes(file):await fetchReference(ref,controller.signal)
   const result=await classify(data)
   if(id!==revision)return
   if(result==='v006')throw Error('This is v006. Hackmera uses the v008 reference for SP140A. There is no direct v006 installer.')
   if(result!==ref.target)throw Error('This is '+result+'. Your selected sensor requires '+ref.target+'. Installation blocked.')
   base=data;target=result
   note('build-id','Verified '+target+' for '+ref.sensor+'. The file is ready to use.','success')
  }catch(e){
   if(id!==revision)return
   const message=!file&&(e.name==='AbortError'||e.name==='TypeError')?'Couldn’t reach GitHub. Try again or use View source to download the .bin, then open it here.':e.message
   note('build-id',message,'caution')
  }finally{
   clearTimeout(timer)
   if(id===revision){
    request=null
    $('get-reference').disabled=$('base').disabled=false
    gate()
   }
  }
 }
 action('get-reference',()=>readBase(null))
 action('base',()=>pick('.bin',readBase))
 action('recovery',async()=>{
  if(!compatible()||!$('confirm').checked)return
  const id=revision
  $('recovery').disabled=true
  try{
   const bundle=await kit(target,base)
   if(id!==revision||step!==3)return
   zip(bundle.restore,target+'-restore')
   recovered=true
   note('package-status','Check your Downloads folder for Hackmera-'+target+'-restore.zip. Keep it separate from the installer.','success')
  }finally{gate()}
 })
 async function transfer(isReader){
  if(!ready()||step!==4)return
  const id=revision,output=isReader?'reader-status':'transfer-status'
  // Ask for the directory during the button press, before asynchronous
  // package creation can consume the browser’s user activation.
  let destination
  if(!isReader&&!copyManually){
   try{destination=await folder('readwrite')}
   catch{
    setTransferMode(true)
    note(output,'No files were written. If Chrome blocked the drive, use the inactive ZIP below.','caution')
    return
   }
  }
  if(id!==revision||step!==4)return
  $('switch-transfer').disabled=$('stage').disabled=$('package').disabled=$('verify-stage').disabled=$('verify-reader').disabled=true
  if(isReader){reader=null;$('copy-steps').hidden=true}
  else{staged=null;$('transfer-guide').hidden=true}
  note(output,destination?'Writing and checking the inactive files. Keep the cable connected.':'Building the ZIP on this device…')
  try{
   const {install}=await kit(target,base)
   if(id!==revision||step!==4)return
   if(isReader){
    zip(install,target+'-install')
    reader=install
    $('copy-steps').hidden=false
   }else{
    if(destination){
     await stageCard(destination,install)
     $('transfer-copy').textContent='The first copy check passed. Leave HMXFER.DAT under its temporary name for now.'
    }else{
     zip(inactiveFiles(install),target+'-inactive')
     $('transfer-copy').textContent='Extract Hackmera-'+target+'-inactive.zip on your computer. Copy its contents next to DCIM. Leave HMXFER.DAT under that name so the camera cannot start the update yet.'
    }
    if(id!==revision||step!==4)return
    staged=install
    $('transfer-guide').hidden=false
    $('verify-label').textContent='Verify reconnected card'
   }
   note(output,'')
  }catch(e){
   if(id===revision){
    if(isReader)$('copy-steps').hidden=false
    note(output,'No update activated. '+e.message,'caution')
   }
  }finally{
   $('switch-transfer').disabled=$('verify-stage').disabled=false
   $('verify-reader').disabled=!reader
   gate()
  }
 }
 async function verify(isReader){
  if(!ready()||step!==4||(isReader&&!reader))return
  const output=isReader?'reader-status':'transfer-status',id=revision
  let dir
  try{dir=copyManually?await verificationFolder():await folder()}
  catch(e){
   if(copyManually)throw e
   setTransferMode(true)
   note(output,'No folder selected. Choose Verify again to read the folder without direct access. Keep the files as they are.','caution')
   return
  }
  if(id!==revision||step!==4)return
  $('switch-transfer').disabled=$('verify-stage').disabled=$('verify-reader').disabled=$('stage').disabled=$('package').disabled=true
  note(output,'Comparing the saved files with your installer…')
  try{
   const install=isReader?reader:staged||(await kit(target,base)).install
   const name=isReader?await verifyReader(dir,install):await stageCard(dir,install,true)
   if(id!==revision||step!==4)return
   note(output,'')
   $('activate-update').hidden=isReader
   $('update-name').textContent=name
   note('transfer-ok','All '+Object.keys(install).length+' installer files match. '+(isReader?'The update file is active.':'The update file is still inactive.'),'success')
   $('start-source').textContent=isReader?
    'Eject the card from the reader. Put it in the fully charged camera with the power off and USB disconnected.':
    'Once the file has its new name, safely eject the drive and unplug USB-C. Leave the card in the fully charged camera.'
   showStep(5)
  }catch(e){
   if(id===revision)note(output,'Verification incomplete. '+e.message+(isReader?' Keep the card out of the camera.':' Leave HMXFER.DAT inactive.'),'caution')
  }finally{
   $('switch-transfer').disabled=$('verify-stage').disabled=false
   $('verify-reader').disabled=!reader
   gate()
  }
 }
 action('stage',()=>transfer(false))
 action('package',()=>transfer(true))
 action('verify-stage',()=>verify(false))
 action('verify-reader',()=>verify(true))
 action('copy-name',async()=>{await navigator.clipboard.writeText($('update-name').textContent);toast('Copied filename')})
 return {load,get target(){return target}}
}
