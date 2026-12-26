import {stageCard,verifyReader,inactiveFiles} from './kit.js'
import {preferFileInput,verificationFolder} from './card.js'
import {mediaBackup} from './backup.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,copyFilename,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,el,icon,action,pick,folder} from './ui.js'

export function installer(kit,zip){
 let card=null,step=0,family=null,manual=false,base=null,target=null
 let request=null,revision=0,staged=null,reader=null,copyManually=false,busy=false
 let downloaded=false
 const backup=mediaBackup('install-backup',gate)
 const direct='Choose the camera drive. When Chrome asks, allow Hackmera to save files there. We’ll copy the installer for you. You decide when to start the update.'
 const manualCopy='Download the installer to your computer. Next, we’ll show you where to copy its files on the camera.'
 function setTransferMode(useFiles){
  copyManually=useFiles
  $('method-title').textContent=useFiles?'Copy over USB-C using your file manager':'Let Hackmera copy the files over USB-C'
  $('install-method').textContent=!useFiles?direct:preferFileInput()?
   'Chrome on Linux can treat the camera drive as a system folder. Download the ZIP, then use your file manager to copy the files. We’ll show you where.':manualCopy
  $('stage').querySelector('svg').replaceWith(icon(useFiles?'Download':'Usb'))
  $('stage-label').textContent=useFiles?'Download installer ZIP':'Copy installer to camera'
  // The folder input grants read access only. Retrying the directory picker
  // here causes Chrome's protected-folder dialog before JS can handle it.
  $('alternative-method').textContent=useFiles?'Prefer to skip the ZIP? Save each installer file separately, then check the copies here.':manualCopy
  $('switch-transfer').replaceChildren(icon(useFiles?'File':'Download'),useFiles?'Show individual files':'Download installer ZIP')
 }
 const confirmed=()=>family&&(manual||$('original-photo').checked)
 const compatible=()=>confirmed()&&base&&references[family].target===target
 const ready=()=>compatible()&&$('confirm').checked
 function showStep(n){
  step=n
  for(let i=0;i<=5;i++)$('step-'+i).hidden=n!==i
  $('wizard').classList.toggle('welcome',n===0)
  $('step-nav').hidden=n<1||n>4
  $('step-count').textContent='Step '+n+' of 4'
  progress('progress',n)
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
  if(!$('page-install').hidden)focusTitle($('step-'+n).querySelector('h1'))
 }
 function gate(){
  $('next-family').disabled=!confirmed()
  $('next-base').disabled=!compatible()
  backup.disabled=busy
  const waiting=busy||backup.active
  $('confirm').disabled=!compatible()||waiting
  $('back').disabled=waiting
  for(const id of ['stage','switch-transfer','package','resume-transfer','verify-stage','verify-reader','restart-transfer'])$(id).disabled=waiting||!ready()
  $('next-base').className=compatible()?'primary':'secondary'
  $('get-reference').className=compatible()?'secondary':'primary'
 }
 function transferView(mode){
  $('transfer-setup').hidden=!!mode
  $('transfer-guide').hidden=mode!=='usb'
  $('copy-steps').hidden=mode!=='reader'
  $('restart-transfer').hidden=!mode
  $('transfer-title').textContent=!mode?'Copy the installer':mode==='reader'?'Check the card in the reader':'Check the copy on the camera'
  $('reader-guide').open=$('file-guide').open=false
  note('transfer-status','')
  $('update-name').textContent=''
  if(!mode){
   staged=reader=null
   downloaded=false
   for(const link of $('transfer-copy').querySelectorAll('a[download]'))URL.revokeObjectURL(link.href)
   $('transfer-copy').replaceChildren()
  }
 }
 function forgetFile(){
  revision++
  request?.abort()
  request=null
  busy=false
  base=target=null
  $('get-reference').disabled=$('base').disabled=false
  $('confirm').checked=false
  note('build-id','')
  transferView(null)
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
  backup.load(next)
  $('old-files').hidden=!!next&&!next.modified
  setTransferMode(next?!next.dir:preferFileInput())
  reset()
  if(next?.installed){
   $('installed-info').textContent='The card records a successful startup of Hackmera '+next.version+' on '+next.target+' ('+references[next.target==='v008'?'early':'late'].sensor+').'
   $('cleanup').hidden=!next.pending
   $('update-card').disabled=next.pending
   showStep(5)
  }else if(next){
   if(next.warning)note('family',next.warning,'caution')
   else if(next.sample)identify(next.sample,next.family)
   else note('family','No original JPEG found. Choose an unedited photo from this camera.','caution')
   showStep(1)
  }else showStep(0)
 }
 load(null)
 $('original-photo').onchange=forgetFile
 $('confirm').onchange=()=>{revision++;transferView(null);gate()}
 action('manual',()=>{reset();showStep(1)})
 action('back',()=>{
  if(step===2)forgetFile()
  if(step===3&&$('transfer-setup').hidden){transferView(null);showStep(3);return}
  if(step===4)$('update-name').textContent=''
  showStep(step===1&&card?.installed?5:step-1)
 })
 action('next-family',()=>{if(confirmed())showStep(2)})
 action('next-base',()=>{if(compatible())showStep(3)})
 action('check-jpeg',()=>pick('.jpg,.jpeg',async f=>{
  const id=revision
  const result=await checkPhoto(f)
  if(id===revision&&step===1)identify(f,result)
 }))
 action('manual-sensor',()=>chooseSensor(type=>{
  reset();manual=true;family=type
  note('family',references[type].sensor+' selected manually. Only continue if you have independently confirmed this sensor.','caution')
  gate()
 }))
 async function readBase(file){
  if(step!==2||!confirmed())return
  forgetFile()
  const ref=references[family],id=revision
  const controller=request=new AbortController()
  $('get-reference').disabled=$('base').disabled=true
  note('build-id',file?'Checking the file on this device…':'Getting '+ref.target+' from GitHub and checking the download…')
  try{
   const data=await readFirmware(family,file,controller)
   if(id!==revision)return
   base=data;target=ref.target
   note('build-id','Verified '+target+' for '+ref.sensor+'. The file is ready to use.','success')
  }catch(e){
   if(id===revision)note('build-id',e.message,'caution')
  }finally{
   if(id===revision){
    request=null
    $('get-reference').disabled=$('base').disabled=false
    gate()
   }
  }
 }
 action('get-reference',()=>readBase(null))
 action('base',()=>pick('.bin',readBase))
 function showFiles(files){
  // Only expose the same inactive files as the USB ZIP. Each link is a
  // local download initiated by the user, with no directory access request.
  const links=el('div',{className:'installer-files'})
  for(const [name,data] of Object.entries(files)){
   const href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
   links.append(el('a',{href,download:name},icon('Download'),el('code',{},name),
    el('small',{},data.length>=1048576?(data.length/1048576).toFixed(1)+' MB':Math.ceil(data.length/1024)+' KB')))
  }
  $('transfer-copy').replaceChildren(el('strong',{},'Save all '+links.childElementCount+' files beside DCIM.'),
   'Right-click each filename and choose “Save link as…” to select the camera drive. You can also download them to your computer and copy them over.',links,
   'Keep the names exactly as shown. The camera ignores HMXFER.DAT until you rename it after the check.')
 }
 async function transfer(method){
  if(!ready()||step!==3||busy||backup.active||(method==='direct'&&copyManually))return
  const id=revision
  busy=true;gate()
  let destination
  try{
   // Ask from the button press so Chrome still has the user's permission
   // to show the picker. Never assume a folder used for a photo is a drive.
   if(method==='direct'){
    try{destination=await folder('readwrite')}
    catch{
     if(id!==revision)return
     setTransferMode(true)
     $('reader-guide').open=false
     note('transfer-status','No files were written. If Chrome won’t let you choose the drive, download the installer ZIP and copy the files yourself.','caution')
     return
    }
   }
   if(id!==revision||step!==3)return
   note('transfer-status',destination?'Copying and checking the installer. Keep the cable connected.':'Preparing the installer on this computer…')
   const {install}=await kit(target,base)
   if(id!==revision||step!==3)return
   if(method==='reader'){
    zip(install,target+'-card-reader')
    reader=install
    transferView('reader')
   }else{
    const files=inactiveFiles(install)
    if(destination){
     await stageCard(destination,install)
     if(id!==revision||step!==3)return
     $('transfer-copy').replaceChildren(el('strong',{},'The files are on the camera.'),'Leave HMXFER.DAT under that name for now. This keeps the camera from starting an unchecked update.')
    }else if(method==='files'){
     showFiles(files)
    }else{
     zip(files,target+'-installer-usb')
     $('transfer-copy').replaceChildren(el('strong',{},'Extract Hackmera-'+target+'-installer-usb.zip on your computer.'),
      'Copy all '+Object.keys(files).length+' files from inside the ZIP to the camera drive, next to ',el('code',{},'DCIM'),'. Leave ',el('code',{},'HMXFER.DAT'),' under that name so the camera ignores it until we’ve checked the copy.')
    }
    $('drive-files').replaceChildren(
     el('li',{},icon('FolderOpen'),el('code',{},'DCIM'),'Your photo folder'),
     ...Object.keys(files).map(name=>el('li',{},icon('File'),el('code',{},name))))
    downloaded=!destination
    staged=install
    transferView('usb')
    if(method==='files')$('transfer-title').textContent='Save the installer files'
   }
   showStep(3)
  }catch(e){
   if(id===revision)note('transfer-status','No update started. '+e.message,'caution')
  }finally{
   if(id===revision){busy=false;gate()}
  }
 }
 async function verify(isReader){
  if(!ready()||busy||step!==3||(isReader&&!reader))return
  const id=revision
  busy=true;gate()
  let dir
  try{
   const useFiles=copyManually||downloaded
   try{dir=useFiles?await verificationFolder():await folder()}
   catch(e){
    if(useFiles)throw e
    if(id!==revision)return
    setTransferMode(true)
    note('transfer-status','No drive selected. Try the check again to use Chrome’s other folder picker. Choose the camera drive and confirm “Upload”. Your files stay on this computer.','caution')
    return
   }
   if(id!==revision||step!==3)return
   note('transfer-status','Comparing the saved files with your installer…')
   const install=isReader?reader:staged||(await kit(target,base)).install
   const name=isReader?await verifyReader(dir,install):await stageCard(dir,install,true)
   if(id!==revision||step!==3)return
   note('transfer-status','')
   $('activate-update').hidden=isReader
   $('update-name').textContent=isReader?'':name
   note('transfer-ok','All '+Object.keys(install).length+' files match. '+(isReader?'The card is ready to put in the camera.':'You can now rename the update file.'),'success')
   $('start-source').textContent=isReader?
    'Eject the card from the reader. Put it in the fully charged camera with the power off and USB disconnected.':
    'Once the file has its new name, safely eject the drive and unplug USB-C. Leave the card in the fully charged camera.'
   showStep(4)
  }catch(e){
   if(id===revision&&e.name!=='AbortError')note('transfer-status','Check failed. '+e.message+(isReader?' Keep the card out of the camera.':' Leave HMXFER.DAT unchanged. Copy the files again and retry.'),'caution')
  }finally{
   if(id===revision){busy=false;gate()}
  }
 }
 action('stage',()=>transfer(copyManually?'zip':'direct'))
 action('switch-transfer',()=>transfer(copyManually?'files':'zip'))
 action('package',()=>transfer('reader'))
 action('restart-transfer',()=>{transferView(null);showStep(3)})
 action('resume-transfer',()=>verify(false))
 action('verify-stage',()=>verify(false))
 action('verify-reader',()=>verify(true))
 action('copy-name',()=>copyFilename('update-name'))
 return {load,get target(){return target}}
}
