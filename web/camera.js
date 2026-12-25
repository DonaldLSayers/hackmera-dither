import {zipSync} from 'fflate'
import {soundSlots,rgb565} from './model.js'
import {identifyJPEG,classify,latest,makeWav,pack,readText,writeCard,stageCard} from './kit.js'
import {$,el,safe,action,button,tool,dialog,close,pick,folder,download,blob,bytes,picture,toast} from './ui.js'

const images='image/jpeg,image/png,image/webp'
const option=(text,value)=>el('option',{value},text)
const get=async path=>{
 const r=await fetch('/kit/'+path)
 if(!r.ok)throw Error('Could not load camera software. Check your connection.')
 return r
}
const zip=(files,label)=>download(zipSync(files,{level:0}),'Hackmera-'+label+'.zip','application/zip')
export function camera({settings,films},save){
 const assets={}
 let family=null,target=null,base=null,recovered=false
 async function kit(version,original){
  const manifest=await (await get('manifest.json')).json()
  const module=await bytes(await get(version+'.arm'))
  return pack({manifest,module,target:version,base:original,settings,films,assets})
 }
 for(const id of ['start','flash']){
  $(id).selectedIndex=settings[id]
  $(id).onchange=()=>{settings[id]=$(id).selectedIndex;save()}
 }
 function switches(){
  for(const id of ['remember','raw','defer']){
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
  assets.intro=data;$('clear-animation').hidden=false
  $('frame-info').textContent=files.length+' frames · '+files.map(f=>f.name).join(' → ')
 },true))
 action('clear-animation',()=>{delete assets.intro;$('clear-animation').hidden=true;$('frame-info').textContent=initial})
 const sync=()=>{
  const select=el('select',{ariaLabel:'Installed version'},option('Select installed version',''),option('v008 · SP140A','v008'),option('v012 · OV9732','v012'))
  if(target&&target!=='v006')select.value=target
  const actions=[el('p',{},'For a camera running Hackmera. Replaces its card module, films and settings. Changing the configuration resets saved camera preferences. Back up the current files first.')]
  if(assets.logo||soundSlots.some((_,i)=>assets[i])||settings.defer)actions.push(el('p',{className:'warning'},'The startup picture, replacement sounds and early power-on behaviour only change during installation.'))
  if(window.showDirectoryPicker)actions.push(button('Choose card and sync',async()=>{
   const dir=await folder('readwrite')
   const report=await readText(dir,'HACKLOG.TXT')
   const version=report?.match(/^Hackmera [^ ]+ (v008|v012) at /)?.[1]
   if(!version)throw Error('No matching Hackmera log. Choose the top folder of an installed card.')
   const {files}=await kit(version)
   const confirm=button('Replace and verify',async()=>{
    confirm.disabled=true
    try{await writeCard(dir,files,version);close();toast('Files read back correctly. Eject before disconnecting.')}
    finally{confirm.disabled=false}
   },'FolderSync','primary')
   dialog('Sync to '+dir.name+'?',el('p',{},'Detected '+version+'. The following files will be written to the card. Leave it connected until verification finishes.'),el('code',{},Object.keys(files).join(' · ')),confirm,button('Cancel',close))
  },'FolderSync','primary'))
  actions.push(el('h3',{},'Manual copy'),select,button('Download card files',async()=>{
   if(!select.value)throw Error('Choose the version already installed on your camera.')
   const {files}=await kit(select.value)
   zip(files,select.value+'-card');close()
  },'Package'),el('a',{href:'#install',onclick:close},'First installation →'))
  dialog('Sync to card',...actions)
 }
 action('sync',sync);action('send',sync)
 const compatible=()=>!!base&&((target==='v008'&&family==='early')||(target==='v012'&&family==='late'))
 function gate(clear=true){
  if(clear){$('confirm').checked=false;recovered=false;$('package-status').hidden=true}
  const good=compatible()
  $('confirm').disabled=!good;$('recovery').disabled=!good||!$('confirm').checked
  $('package').disabled=$('stage').disabled=$('recovery').disabled||!recovered
  if(target){
   $('build-id').textContent=target==='v006'?'Verified v006. No exact module is available for this build.':
    'Verified '+target+' file. '+(good?'Sensor selection matches.':family?'Sensor mismatch. Installation blocked.':'Identify the sensor to continue.')
  }
 }
 gate();$('confirm').onchange=()=>gate(false)
 async function check(f){
  family=null;gate()
  family=await identifyJPEG(await bytes(f.slice(0,1424)))
  $('family').textContent=family==='early'?'Likely SP140A · v006 or v008 family. A photo cannot identify the exact build.':'Unknown. A missing match does not identify a later sensor.'
  gate()
 }
 action('check-jpeg',()=>pick('.jpg,.jpeg',check))
 action('choose-card',async()=>check(await latest(await folder(),false)))
 $('family').after(button('I know the sensor model',()=>{
  const choose=(type,label)=>{family=type;$('family').textContent=label+' · manually identified';gate();close()}
  dialog('Known sensor only',el('p',{},'Use an independent sensor identification or your own verified firmware backup. The logo, USB name and version screen are inconclusive.'),
   button('SP140A · early',()=>choose('early','SP140A')),button('OV9732 · later',()=>choose('late','OV9732')),button('Cancel',close))
 },null,'muted'))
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
  if(part==='install')$('page-install').querySelector('details').open=true
 }
 $('stage').hidden=!window.showDirectoryPicker
 action('stage',async()=>{
  if(!compatible()||!recovered||!$('confirm').checked)return
  const {install}=await kit(target,base)
  const status=el('p',{},'For a first installation only. Connect with the card inside and choose its top folder. This step uses a temporary name so the camera cannot install a partial copy.')
  const write=button('Copy inactive files',async()=>{
   write.disabled=verify.disabled=true
   try{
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
    const dir=await folder()
    const filename=await stageCard(dir,install,true)
    const code=el('code',{className:'filename'},filename)
    dialog('All files match',el('p',{},'If fully charged and ready to install, use your file manager to rename HMXFER.DAT on the card to this exact name, including the extension.'),
      code,button('Copy filename',async()=>{await navigator.clipboard.writeText(filename);toast('Copied filename')},'Copy'),
      el('p',{},'Eject safely and unplug. Power on. Leave the camera alone until Upgrade reaches 100%. Hold power to switch off, then restart. See Install from microSD for the last step.'))
    $('page-install').querySelector('details').open=true
   }catch(e){status.textContent='Verification incomplete. Leave HMXFER.DAT inactive. '+e.message}
   finally{write.disabled=verify.disabled=false}
  },'Check')
  dialog('Prepare connected card',status,write,verify)
 })
 action('recovery',()=>prepare('restore'));action('package',()=>prepare('install'))
}
