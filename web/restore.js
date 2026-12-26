import {checkDestination,compareFiles,packRestore} from './kit.js'
import {inspectCard,verificationFolder} from './card.js'
import {mediaBackup} from './backup.js'
import {references,source} from './reference.js'
import {note,progress,focusTitle,copyFilename,checkPhoto,chooseSensor,readFirmware} from './guide.js'
import {$,action,pick,download} from './ui.js'

const pages=['restore-identify','restore-copy','restore-start']
function mismatched(card,family){
 const expected=references[family].target
 return (card?.target&&card.target!==expected)||(card?.config?.target&&card.config.target!==expected)||
  (card?.family&&card.family!==family)
}
export function restorePage(cameraModule,zip,connect){
 let card=null,family=null,prepared=null,original=null,revision=0,request=null,busy=false
 const backup=mediaBackup('restore-backup',gate)
 function show(index,focus=true){
  pages.forEach((id,i)=>{$(id).hidden=i!==index})
  progress('restore-progress',index+1)
  if(focus&&!$('page-restore').hidden)focusTitle($(pages[index]).querySelector('h2'))
 }
 function gate(){
  backup.disabled=busy
  for(const id of ['restore-confirm','restore-jpeg','restore-manual','restore-connect','restore-verify','restore-reset','restore-repeat'])$(id).disabled=busy||backup.active
  $('restore-download').disabled=$('restore-local').disabled=busy||!family||!$('restore-confirm').checked
 }
 function reset(){
  revision++
  request?.abort()
  request=family=prepared=original=null
  busy=false
  $('restore-name').textContent=''
  $('restore-alternative').open=false
  $('restore-confirm').checked=false
  $('restore-evidence').hidden=$('restore-version').hidden=true
  $('restore-jpeg').querySelector('span').textContent='Choose an original JPEG'
  for(const id of ['restore-family','restore-status','restore-saved','restore-check','restore-verified'])note(id,'')
  gate();show(0,false)
 }
 function identify(type,via,file){
  reset()
  const byPhoto=via==='photo'
  if(byPhoto)$('restore-jpeg').querySelector('span').textContent='Choose another JPEG'
  if(!type){
   note('restore-family',byPhoto?'We couldn’t identify the sensor from '+file+'. Try another original JPEG. An unknown photo does not identify a later camera.':'No confirmed Hackmera installation on this card. Choose an original JPEG taken before installation.','caution')
   return
  }
  const ref=references[type]
  if(mismatched(card,type)){
   note('restore-family','The selected sensor and camera card disagree. Check that the card and photo belong to the same camera. Disconnect the wrong card before trying again.','caution')
   return
  }
  family=type
  const reason=byPhoto?file+' matches the earlier sensor':via==='card'?'The last successful Hackmera startup on this card used '+ref.target:'Sensor selected manually'
  note('restore-family',reason+' · '+ref.sensor+'.',via==='manual'?'caution':'success')
  $('restore-evidence').hidden=$('restore-version').hidden=false
  $('restore-evidence').querySelector('span').textContent=byPhoto?'I took this photo on this camera with Kodak software.':
   via==='card'?'This card was last used with the camera I want to restore.':'I independently confirmed that my camera uses the '+ref.sensor+' sensor.'
  $('restore-title').textContent='Kodak '+ref.target+' for '+ref.sensor
  $('restore-source').href=source(ref)
  $('restore-help').textContent=type==='early'?'A JPEG can’t distinguish v006 from v008. This restores v008 for both. We’ve tested it on one physical camera.':
   'Experimental. We’ve tested this restore in a simulator only. Use it only with a confirmed OV9732 camera.'
  gate()
 }
 function load(next){
  card=next
  backup.load(next)
  if(!next&&prepared)return // Keep the instructions through ejection and restart.
  if(next?.installed)identify(next.target==='v008'?'early':'late','card')
  else if(next?.sample&&next.family)identify(next.family,'photo',next.sample.name)
  else if(next)identify(null,'card')
  else reset()
 }
 function again(){reset();load(card);show(0)}
 action('restore-connect',()=>connect('stay'))
 action('restore-manual',()=>chooseSensor(type=>identify(type,'manual')))
 action('restore-jpeg',()=>pick('.jpg,.jpeg',async f=>{
  reset()
  const id=revision
  try{
   const result=await checkPhoto(f)
   if(id===revision)identify(result,'photo',f.name)
  }catch{if(id===revision)note('restore-family','Couldn’t read this photo. Choose an original JPEG from this camera.','caution')}
 }))
 $('restore-confirm').onchange=gate
 function saveZip(){zip(prepared.files,references[family].target+'-restore-usb')}
 async function prepare(file){
  if(!family||!$('restore-confirm').checked||busy)return
  const id=revision,ref=references[family]
  busy=true;gate()
  request=new AbortController()
  note('restore-status',file?'Checking the file on this computer…':'Getting Kodak '+ref.target+' from GitHub and checking it…')
  try{
   const base=await readFirmware(family,file,request)
   if(id!==revision)return
   const bundle=await packRestore({base,target:ref.target,...await cameraModule(ref.target)})
   if(id!==revision)return
   prepared=bundle;original=base
   const saved=file?.name.toUpperCase()==='HMXFER.DAT'
   if(!saved)saveZip()
   note('restore-saved',(saved?'Using your verified copy of Kodak '+ref.target+'.':'Look in Downloads for Hackmera-'+ref.target+'-restore-usb.zip.')+' The camera is unchanged.','success')
   show(1)
  }catch(e){
   if(id===revision)note('restore-status',e.message,'caution')
  }finally{
   if(id===revision){busy=false;request=null;gate()}
  }
 }
 action('restore-download',()=>prepare(null))
 action('restore-local',()=>pick('.bin,.dat',prepare))
 action('restore-repeat',saveZip)
 action('restore-archive',()=>download(original,'Kodak-'+references[family].target+'.bin','application/octet-stream'))
 action('restore-reset',again)
 action('restore-again',again)
 action('restore-verify',async()=>{
  if(!prepared||busy)return
  const id=revision
  busy=true;gate()
  try{
   const dir=await verificationFolder()
   if(id!==revision)return
   note('restore-check','Checking both copies…')
   await checkDestination(dir)
   const snapshot=await inspectCard(dir.entries)
   if(id!==revision)return
   if(mismatched(snapshot,family))throw Error('This card records a different camera version. Check which camera it belongs to.')
   await compareFiles(dir,Object.entries(prepared.files))
   if(id!==revision)return
   $('restore-name').textContent=prepared.name
   note('restore-verified','Both files match the Kodak '+references[family].target+' restore package.','success')
   show(2)
  }catch(e){
   if(id===revision&&e.name!=='AbortError')note('restore-check',e.message+' Leave HMXFER.DAT unchanged. Check the card and try again.','caution')
  }finally{
   if(id===revision){busy=false;gate()}
  }
 })
 action('restore-copy-name',()=>copyFilename('restore-name'))
 load(null)
 return {load}
}
