import {zipSync} from 'fflate'
import {readDirectory,sensor,verificationFolder} from './card.js'
import {soundSlots,rgb565,cardId} from './model.js'
import {identifyJPEG,classify,makeWav,pack,writeCard,stageCard,inactiveFiles} from './kit.js'
import {$,el,safe,action,button,tool,dialog,close,pick,folder,download,blob,bytes,picture,toast,canvas,drawIcon} from './ui.js'

const images='image/jpeg,image/png,image/webp'
const option=(text,value)=>el('option',{value},text)
const get=async path=>{
 const r=await fetch('/kit/'+path)
 if(!r.ok)throw Error('Could not load camera software. Check your connection.')
 return r
}
const zip=(files,label)=>download(zipSync(files,{level:0}),'Hackmera-'+label+'.zip','application/zip')
export function camera({settings,films},save,onRestore,onWritten){
 let card=null
 const assets={}
 let family=null,target=null,base=null,recovered=false
 async function kit(version,original,list=films){
  const manifest=await (await get('manifest.json')).json()
  const module=await bytes(await get(version+'.arm'))
  const stored=!original&&card?.installed?card.config:null
  const options={...settings,active:stored?.active||0,generation:stored?(stored.generation+1)&255:0}
  if(stored){
   options.defer=stored.settings.defer
   if(!options.defer)options.sounds=[true,...options.sounds.slice(1)]
  }
  if(!stored&&!assets.intro)options.animation=false
  return pack({manifest,module,target:version,base:original,settings:options,films:list,assets})
 }
 for(const id of ['start','flash']){
  $(id).selectedIndex=settings[id]
  $(id).onchange=()=>{settings[id]=$(id).selectedIndex;save()}
 }
 function switches(){
  for(const id of ['remember','raw','detail','defer']){
   $(id).checked=!!settings[id]
   $(id).onchange=()=>{
    settings[id]=$(id).checked
    if(id==='defer'&&!settings.defer){settings.sounds[0]=true;sounds()}
    save()
   }
  }
 }
 switches()
 function sounds(){
  $('sounds').replaceChildren(...soundSlots.map(([label,,limit,rate,bits],i)=>{
   const check=el('input',{type:'checkbox',ariaLabel:label,className:'toggle',checked:settings.sounds[i],onchange:()=>{
    settings.sounds[i]=check.checked
    if(i===0&&!check.checked){settings.defer=true;$('defer').checked=true;toast('Power-on control takes effect after a fresh install.')}
    save()
   }})
   const max=(limit-44)*8/bits
   const picker=button(assets[i]?'Replace':'Choose',()=>pick('audio/*',async file=>{
    if(file.size>15e6)throw Error('Choose a short sound under 15 MB.')
    const context=new OfflineAudioContext(1,max,rate)
    const source=context.createBufferSource()
    source.buffer=await context.decodeAudioData(await file.arrayBuffer())
    source.connect(context.destination);source.start()
    const out=(await context.startRendering()).getChannelData(0)
    assets[i]=makeWav(out.slice(0,Math.ceil(source.buffer.duration*rate)),i)
    if(source.buffer.duration>max/rate)toast('Trimmed to '+(max/rate).toFixed(2)+' seconds to fit the camera.')
    sounds()
   }),null,'muted')
   const row=el('div',{className:'row sound'},el('span',{},label),el('span',{className:'spacer'}))
   if(assets[i])row.append(tool('Play '+label,'Play',async()=>{
    const url=URL.createObjectURL(new Blob([assets[i]],{type:'audio/wav'}))
    try{await new Audio(url).play()}finally{setTimeout(()=>URL.revokeObjectURL(url),4000)}
   }),tool('Restore '+label,'X',()=>{delete assets[i];sounds()}))
   row.append(picker,check)
   return row
  }))
 }
 sounds()
 action('logo',()=>pick(images,async f=>{
  const c=await picture(f,160,80)
  for(let n=95;n>=10;n-=5){
   const data=await bytes(await blob(c,'image/jpeg',n/100))
   if(data.length<=3584){
    assets.logo=data;$('logo-view').replaceChildren(c);$('remove-logo').hidden=false;return
   }
  }
  throw Error('This picture is too detailed for the startup slot. Choose a simpler image.')
 }))
 action('remove-logo',()=>{delete assets.logo;$('logo-view').textContent='Original';$('remove-logo').hidden=true})
 const initial=$('frame-info').textContent
 action('animation',()=>pick(images,async files=>{
  if(files.length<2||files.length>8)throw Error('Select between two and eight frames together.')
  files.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
  const data=new Uint8Array(12+25600*files.length),d=new DataView(data.buffer)
  d.setUint32(0,0x31414d48,true);d.setUint32(4,files.length,true);d.setUint32(8,12,true)
  let pos=12
  for(const file of files){
   const c=await picture(file,160,80),p=c.getContext('2d').getImageData(0,0,160,80).data
   for(let i=0;i<p.length;i+=4,pos+=2)d.setUint16(pos,rgb565(p[i],p[i+1],p[i+2]),true)
  }
  assets.intro=data;settings.animation=true;save();$('clear-animation').hidden=false
  $('frame-info').textContent=files.length+' frames · '+files.map(f=>f.name).join(' → ')
 },true))
 action('clear-animation',()=>{settings.animation=false;delete assets.intro;save();$('clear-animation').hidden=true;$('frame-info').textContent=initial})
 function mirror(){
  const cfg=card?.config
  const writable=card?.installed
  const changed=cfg&&(!!assets.intro||Object.keys(cfg.settings).some(k=>JSON.stringify(cfg.settings[k])!==JSON.stringify(settings[k])))
  $('mirror-text').textContent=!cfg?'Connect a Hackmera card to read camera settings.':!writable?'Saved card defaults · startup unconfirmed':
   changed?'Unsynced changes · sync to apply on next startup':(cfg.saved?'Read from camera settings':'Read from card defaults')+' · '+(settings.raw?'RAW + JPEG':'JPEG only')
  if(cfg&&settings.defer!==cfg.settings.defer)$('mirror-text').textContent='Power-on sound changes require a fresh installation. Other controls can sync to the card.'
  $('reset-camera').hidden=!cfg||!changed
 }
 function reload(){
  if(!card?.config)return
  Object.assign(settings,structuredClone(card.config.settings))
  delete assets.intro
  $('clear-animation').hidden=!settings.animation
  $('frame-info').textContent=settings.animation?'The card has startup animation enabled. Choose new frames to replace it.':initial
  for(const id of ['start','flash'])$(id).selectedIndex=settings[id]
  $('detail').disabled=$('raw').disabled=card.target==='v012'
  switches();sounds();save();mirror();onRestore()
 }
 action('reset-camera',reload)
 const sync=()=>{
  const connected=card?.installed
  const select=el('select',{ariaLabel:'Installed version'},option('Select installed version',''),option('v008 · SP140A','v008'),option('v012 · OV9732','v012'))
  if(connected){select.value=card.target;select.disabled=true}
  else if(target&&target!=='v006')select.value=target
  const actions=[el('p',{},connected?'Review which film simulations to keep on this card. Camera settings and the card module are included.':'For a camera already running Hackmera. Connect first to keep its existing simulations and settings, or choose the installed version for a manual replacement.')]
  if(card?.pending){dialog('Remove the update first',el('p',{},'An update file is still present. Back it up and remove it, then reconnect before changing the card.'),button('Close',close));return}
  if(card?.modified&&!connected){dialog('Check the card',el('p',{},card.warning),button('Close',close));return}
  const items=new Map()
  if(connected)for(const f of card.config.films)items.set(cardId(f.id),f)
  for(const f of films)items.set(cardId(f.id),f)
  const choices=[...items.values()].map(f=>{
   const on=!!card?.config?.films.some(s=>cardId(s.id)===cardId(f.id))
   const check=el('input',{type:'checkbox',checked:!!f.enabled})
   const row=el('label',{},check,drawIcon(canvas(16,16),f.icon),el('span',{},f.name),el('small',{},on?'On card':'Local'))
   return {f,check,row}
  })
  const chosen=()=>choices.filter(x=>x.check.checked).map(x=>({...x.f,enabled:true}))
  const count=el('h3')
  const update=()=>{count.textContent=chosen().length+' / 16 film simulations'}
  for(const {check} of choices)check.onchange=update
  update()
  actions.push(count,el('div',{className:'sync-list'},...choices.map(x=>x.row)),select)
  if(assets.logo||soundSlots.some((_,i)=>assets[i])||settings.defer!==(card?.config?.settings.defer||false))actions.push(el('p',{className:'warning'},'The startup picture, replacement sounds and early power-on behaviour only change during installation.'))
  if(connected&&card.dir)actions.push(button('Write and verify',async e=>{
   const btn=e.currentTarget
   btn.disabled=true
   try{
    const original=card
    if(await original.dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Card write access was not granted.')
    const fresh=await readDirectory(original.dir)
    if(!fresh.installed||fresh.target!==original.target||fresh.config.hash!==original.config.hash||JSON.stringify(fresh.config.settings)!==JSON.stringify(original.config.settings))throw Error('The card changed. Reconnect and review its settings.')
    const {files}=await kit(original.target,null,chosen())
    await writeCard(original.dir,files,original.target)
    close();onWritten(await readDirectory(original.dir));toast('Verified. Eject before disconnecting. Changes apply at startup.')
   }finally{btn.disabled=false}
  },'FolderSync','primary'))
  actions.push(button('Download card files',async()=>{
   if(!select.value)throw Error('Choose the version already installed on your camera.')
   const {files}=await kit(select.value,null,chosen())
   zip(files,select.value+'-card')
   dialog('Copy the card files',el('p',{},'Extract the ZIP on your computer. Copy the files below to the top folder of the card, replacing the existing copies. Eject safely before disconnecting.'),
    el('code',{},Object.keys(files).join(' · ')),el('p',{},'After the next startup, reconnect to read the saved settings.'),button('Done',close,null,'primary'))
  },'Package',card?.dir?'secondary':'primary'))
  if(!connected)actions.push(el('a',{href:'#install',onclick:close},'First installation →'))
  dialog('Sync to card',...actions)
 }
 action('sync',sync);action('send',sync);action('update-card',sync)
 let step=0
 function showStep(n){
  step=n
  for(let i=0;i<6;i++)$('step-'+i).hidden=n!==i
  $('step-nav').hidden=$('progress').hidden=n===0||n===5
  $('step-count').textContent='Step '+n+' of 4'
  $('progress').firstChild.style.width=n*25+'%'
  $('package-status').hidden=true
  $('restore-guide').hidden=n===0
  if(n===2){
   const early=family==='early'
   $('build-help').textContent='Selected '+(early?'SP140A · v008':'OV9732 · v012')+'. Open your own matching backup or download the .bin file below. The app verifies the file locally. It cannot read the internal chip.'
   $('reference').href='https://github.com/the-dumping-grounds/charmera-firmware-'+(early?'v008_test':'v012')
  }
  window.scrollTo(0,0)
 }
 const confirmed=()=>family&&(manual||$('original-photo').checked)
 const compatible=()=>confirmed()&&!!base&&((target==='v008'&&family==='early')||(target==='v012'&&family==='late'))
 function gate(clear=true){
  if(clear){$('confirm').checked=false;recovered=false;$('package-status').hidden=true}
  const good=compatible()
  $('next-family').disabled=!confirmed()
  $('next-base').disabled=$('confirm').disabled=!good
  $('recovery').disabled=!good||!$('confirm').checked
  $('next-recovery').disabled=$('package').disabled=$('stage').disabled=$('recovery').disabled||!recovered
  $('build-id').textContent=target==='v006'?'Verified v006. No exact module is available for this build.':target?
   'Verified '+target+' file. '+(good?'Sensor selection matches.':'Sensor mismatch. Installation blocked.'):'No matching file selected'
 }
 let manual=false
 function reset(){
  base=target=family=null;manual=false
  $('family').textContent='Choose an unedited Charmera JPEG taken with the original software.'
  $('original-label').hidden=true;$('original-photo').checked=false
  gate()
 }
 function identify(f,result){
  reset();family=result
  $('family').textContent='Read the first '+Math.min(1424,f.size).toLocaleString('en-US')+' bytes of '+f.name+' locally. '+(result==='early'?'The header matches the SP140A family (v006 or v008). It cannot distinguish those two versions.':'No known match. This does not identify a later sensor. Try another original JPEG.')
  $('original-label').hidden=!family
  gate()
 }
 function load(next){
  card=next;reset()
  if(next?.config)reload()
  else{$('detail').disabled=$('raw').disabled=false;mirror()}
  if(next?.installed){
   $('installed-info').textContent='Last successful startup · '+next.version+' on '+next.target+' · '+sensor(next.target)+'. '+(next.pending?'Remove the previous JH_ update before syncing.':'Use card sync for settings and simulations. No firmware reinstall is needed.')
   showStep(5)
  }else if(next){
   if(next.sample&&!next.warning)identify(next.sample,next.family)
   else if(next.warning)$('family').textContent=next.warning
   showStep(1)
  }else showStep(0)
 }
 reset();showStep(0);mirror()
 $('original-photo').onchange=()=>gate()
 $('confirm').onchange=()=>gate(false)
 action('manual',()=>showStep(1))
 action('reinstall',()=>{reset();showStep(1)})
 action('back',()=>showStep(step===1&&card?.installed?5:step-1))
 action('next-family',()=>{if(confirmed())showStep(2)})
 action('next-base',()=>{if(compatible())showStep(3)})
 action('next-recovery',()=>{if(recovered)showStep(4)})
 action('check-jpeg',()=>pick('.jpg,.jpeg',async f=>identify(f,await identifyJPEG(await bytes(f.slice(0,1424))))))
 action('manual-sensor',()=>{
  const choose=(type,label)=>{reset();manual=true;family=type;$('family').textContent=label+' · manually identified';gate();close()}
  dialog('Known sensor only',el('p',{},'Use an independent sensor identification or your own verified firmware backup. The logo, USB name and version screen are inconclusive.'),
   button('SP140A · early',()=>choose('early','SP140A')),button('OV9732 · later',()=>choose('late','OV9732')),button('Cancel',close))
 })
 action('base',()=>pick('.bin',async f=>{
  target=null;base=null;gate();$('build-id').textContent='No recognised file selected'
  if(f.size>2097152)throw Error('This image is too large.')
  const b=await bytes(f),v=await classify(b)
  base=b;target=v;gate()
 }))
 async function prepare(part){
  if(!compatible()||!$('confirm').checked||(!recovered&&part==='install'))throw Error('Complete the identification and recovery steps first.')
  const chosen=target,original=base
  const bundle=await kit(chosen,original)
  if(base!==original||target!==chosen||!compatible()||!$('confirm').checked)return
  zip(bundle[part],chosen+'-'+part)
  if(part==='restore'){recovered=true;gate(false)}
  $('package-status').hidden=false
  $('package-status').textContent=part==='restore'?'Check that the recovery ZIP was saved before continuing.':'Extract the installation ZIP and follow the steps below.'
  if(part==='install')$('copy-steps').open=true
 }
 $('install-method').textContent=window.showDirectoryPicker?'For USB-C, prepare the connected card and check it again after reconnecting. For a reader, download the ZIP.':'For USB-C, download an inactive copy first. After you copy it and reconnect, the app checks each file. For a card reader, use the installation ZIP.'
 $('stage').hidden=!window.showDirectoryPicker&&!('webkitdirectory' in document.createElement('input'))
 action('stage',async()=>{
  if(!compatible()||!recovered||!$('confirm').checked)return
  const {install}=await kit(target,base)
  const direct=!!window.showDirectoryPicker
  const status=el('p',{},!direct?'Use a card with a DCIM folder containing at least one photo and no JH_ update or existing Hackmera files. The temporary filename keeps the update inactive.':'For a first installation only. Connect with the card inside and choose its top folder. This step uses a temporary name so the camera cannot install a partial copy.')
  const write=button(direct?'Copy inactive files':'Download inactive ZIP',async()=>{
   write.disabled=verify.disabled=true
   try{
    if(!direct){
     zip(inactiveFiles(install),target+'-inactive')
     status.textContent='Extract the ZIP on your computer. Copy its contents to the top folder of the camera drive. Eject safely, disconnect and reconnect. Keep this tab open. When the disk returns, verify it below.'
     write.hidden=true
     return
    }
    const dir=await folder('readwrite')
    status.textContent='Copying and reading back. Leave the USB cable attached.'
    await stageCard(dir,install)
    status.textContent='First check passed. Eject safely, unplug and reconnect with the same card. Keep this tab open. When the disk returns, verify it below.'
    write.hidden=true
   }catch(e){status.textContent='No update was activated. '+e.message}
   finally{write.disabled=verify.disabled=false}
  },'FolderSync','primary')
  const verify=button('Verify reconnected card',async()=>{
   write.disabled=verify.disabled=true
   try{
    const dir=direct?await folder():await verificationFolder()
    const filename=await stageCard(dir,install,true)
    const code=el('code',{className:'filename'},filename)
    dialog('All files match',el('p',{},'If fully charged and ready to install, use your file manager to rename HMXFER.DAT on the card to this exact name, including the extension.'),
      code,button('Copy filename',async()=>{await navigator.clipboard.writeText(filename);toast('Copied filename')},'Copy'),
      el('p',{},'Eject safely and unplug. Power on. Leave the camera alone until Upgrade reaches 100%. Hold power to switch off, then restart. After reconnecting, check HACKLOG.TXT for “Ready” and remove the JH_ update.'))
    $('copy-steps').open=true
   }catch(e){status.textContent='Verification incomplete. Leave HMXFER.DAT inactive. '+e.message}
   finally{write.disabled=verify.disabled=false}
  },'Check')
  dialog('Prepare connected card',status,write,verify)
 })
 action('recovery',()=>prepare('restore'));action('package',()=>prepare('install'))
 return {load,mirror}
}
