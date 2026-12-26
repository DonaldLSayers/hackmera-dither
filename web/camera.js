import {installer} from './install.js'
import {restorePage} from './restore.js'
import {zipSync} from 'fflate'
import {readDirectory,verificationFolder,inspectCard,sensor} from './card.js'
import {soundSlots,rgb565,cardId,defaultSettings,encodeConfig} from './model.js'
import {makeWav,pack,writeCard,compareFiles} from './kit.js'
import {$,el,icon,safe,action,button,tool,dialog,close,pick,download,blob,bytes,picture,toast,canvas,drawIcon} from './ui.js'

const images='image/jpeg,image/png,image/webp'
const option=(text,value)=>el('option',{value},text)
const get=async path=>{
 const r=await fetch('/kit/'+path)
 if(!r.ok)throw Error('Could not load camera software. Check your connection.')
 return r
}
const zip=(files,label)=>download(zipSync(files,{level:0}),'Hackmera-'+label+'.zip','application/zip')
// Compare what the camera will actually store. The card shortens names
// and reduces icon colours, so the browser originals can look different.
function matchesCard(local,stored){
 if(local===stored)return true
 const encoded=f=>encodeConfig([{...f,enabled:true}],defaultSettings())
 const a=encoded(local),b=encoded(stored)
 return a.length===b.length&&a.every((byte,i)=>byte===b[i])
}
export function camera(state,save,onRestore,onWritten,connect){
 const {settings,films}=state
 state.cameraBase??=structuredClone(settings)
 let card=null
 const assets={}

 async function cameraModule(version){
  const manifest=await (await get('manifest.json')).json()
  const module=await bytes(await get(version+'.arm'))
  return {manifest,module}
 }
 async function kit(version,original,list=films){
  const {manifest,module}=await cameraModule(version)
  const stored=!original&&card?.installed?card.config:null
  const options={...settings,active:stored?.active||0,generation:stored?(stored.generation+1)&255:0}
  if(version==='v012')options.raw=options.detail=false
  if(options.active>=0x80000000&&!list.some(f=>f.enabled&&cardId(f.id)===options.active))options.active=0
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
   picker.ariaLabel=(assets[i]?'Replace':'Choose')+' '+label.toLowerCase()+' sound'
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
 function hasEdits(){
  return !!assets.intro||Object.keys(settings).some(k=>JSON.stringify(state.cameraBase[k])!==JSON.stringify(settings[k]))
 }
 function mirror(){
  const cfg=card?.config
  const writable=card?.installed
  const changed=cfg&&hasEdits()
  $('mirror-text').textContent=!card?'Editing in this browser. Connect to read your camera’s settings.':
   !cfg?'No Hackmera settings found. You can prepare these choices for installation.':!writable?'Saved card defaults · startup unconfirmed':
   changed?'Unsynced changes · sync to apply on next startup':(cfg.saved?'Read from camera settings':'Read from card defaults')+' · '+(settings.raw?'RAW + JPEG':'JPEG only')
  $('settings-connect').hidden=!!card
  $('quality-info').hidden=!!cfg
  $('quality-unavailable').hidden=!(cfg&&card.target==='v012')
  $('usb-guide').hidden=!$('quality-unavailable').hidden
  if(cfg&&settings.defer!==cfg.settings.defer)$('mirror-text').textContent='Power-on sound changes require a fresh installation. Other controls can sync to the card.'
  $('reset-camera').hidden=!cfg||!changed
 }
 function reload(keepEdits=false){
  if(!card?.config)return
  // A replug can bring both camera changes and unfinished browser edits.
  // Keep just the edited values, down to individual sounds and filters.
  const incoming=card.config.settings
  const merge=(local,base,next)=>keepEdits&&local!==base?local:next
  for(const [k,value] of Object.entries(incoming)){
   const base=state.cameraBase[k]
   settings[k]=Array.isArray(value)?value.map((v,i)=>merge(settings[k][i],base?.[i],v)):merge(settings[k],base,value)
  }
  state.cameraBase=structuredClone(incoming)
  if(card.target==='v012')settings.raw=settings.detail=false
  if(!keepEdits)delete assets.intro
  if(!assets.intro&&!incoming.animation)settings.animation=false
  $('clear-animation').hidden=!settings.animation
  if(!assets.intro)$('frame-info').textContent=settings.animation?'The card has startup animation enabled. Choose new frames to replace it.':initial
  for(const id of ['start','flash'])$(id).selectedIndex=settings[id]
  $('detail').disabled=$('raw').disabled=card.target==='v012'
  switches();sounds();save();mirror();onRestore()
 }
 action('reset-camera',()=>reload())
 const installLink=()=>el('a',{href:'#install',onclick:close},'Go to installation →')
 function sync(){
  if(card?.pending){dialog('Remove the update first',el('p',{},'An update file is still present. Back it up and remove it, then reconnect before changing the card.'),button('Close',close));return}
  if(card?.modified&&!card.installed){dialog('Check the card',el('p',{},card.warning),button('Close',close));return}
  if(card?.installed)return reviewSync()
  if(card){
   dialog('Install Hackmera first',el('p',{},'This card has no successful Hackmera startup. You can keep editing here and include your choices during installation.'),installLink(),button('Keep editing',close))
   return
  }
  dialog('Sync to card',
   el('p',{},'Connect your camera to review its film simulations and settings before making changes. Choose the folder containing DCIM.'),
   button('Connect camera',async()=>{
    close()
    const next=await connect('stay')
    if(next.installed)sync()
    else location.hash='install'
   },'Usb','primary'),
   el('p',{},'Sync needs Hackmera on the camera. To share one simulation instead, use Export this simulation in the editor.'),
   installLink(),button('Prepare card files manually',reviewSync,null,'muted'))
 }
 function reviewSync(){
  const reviewed=card,connected=card?.installed
  const select=el('select',{ariaLabel:'Installed version'},option('Choose the installed version',''),option('SP140A · v008','v008'),option('OV9732 · v012','v012'))
  const actions=[]
  if(connected){
   select.value=card.target
   actions.push(el('strong',{className:'sync-mode'},sensor(card.target)+' · '+card.target+' · '+(card.dir?'Direct access':'Read only')))
   if(!card.dir)actions.push(el('p',{},'Download the card files, copy them beside DCIM, then verify the copy here.'))
  }else{
   if(wizard.target)select.value=wizard.target
   actions.push(el('p',{className:'warning'},'Manual replacement overwrites the settings and film simulations on your card. Use this only if Hackmera is already installed and you know the version.'),select)
  }
  actions.push(el('p',{},'Choose which film simulations to keep on the camera. Sync also copies camera settings, original filter choices and the card software.'))
  const items=new Map()
  if(connected)for(const f of card.config.films)items.set(cardId(f.id),f)
  for(const f of films)items.set(cardId(f.id),f)
  const choices=[...items.values()].map(f=>{
   const stored=card?.config?.films.find(s=>cardId(s.id)===cardId(f.id))
   const action=!stored?'Add':matchesCard(f,stored)?'Keep':'Update'
   const check=el('input',{type:'checkbox',checked:!!f.enabled})
   const status=el('small')
   const row=el('label',{},check,drawIcon(canvas(16,16),f.icon),el('span',{},f.name),status)
   return {f,check,row,action,status}
  })
  const chosen=()=>choices.filter(x=>x.check.checked).map(x=>({...x.f,enabled:true}))
  const count=el('h3'),warning=el('p',{className:'warning',role:'status'})
  const buttons=[]
  let busy=false
  function update(){
   const selected=chosen().length
   count.textContent=selected+' / 16 film simulations'
   const removals=[]
   for(const {action,status,check,f} of choices){
    const remove=action!=='Add'&&!check.checked
    if(remove)removals.push(f.name)
    status.textContent=check.checked?action:remove?'Remove':'Skip'
    status.classList.toggle('sync-remove',remove)
    check.disabled=busy
   }
   const messages=[]
   if(selected>16)messages.push('Deselect '+(selected-16)+' to fit the 16 slots on the camera.')
   if(removals.length)messages.push('Removing '+removals.join(', ')+' from the card. Photos are kept.')
   if(!connected&&select.value==='v012')messages.push('The OV9732 version uses standard JPEG. RAW and extra detail will be off.')
   warning.textContent=messages.join(' ')
   warning.hidden=!messages.length
   select.disabled=busy
   for(const b of buttons)b.disabled=busy||!select.value||selected>16
  }
  function finish(fresh){
   const sent=new Set(fresh.config.films.map(f=>cardId(f.id)))
   for(const f of films)f.enabled=sent.has(cardId(f.id))
   onWritten(fresh)
   close()
  }
  function transfer(text,symbol,style,work){
   const b=button(text,async()=>{
    if(busy)return
    if(card!==reviewed)throw Error('The connected card changed. Review your settings again.')
    busy=true;update()
    b.textContent=symbol==='Package'?'Preparing files…':'Checking and writing…'
    try{await work(b)}finally{
     b.replaceChildren(icon(symbol),text)
     busy=false;update()
    }
   },symbol,style)
   buttons.push(b)
  }
  for(const {check} of choices)check.onchange=update
  select.onchange=update
  actions.push(count,el('div',{className:'sync-list'},...choices.map(x=>x.row)),warning)
  if(assets.logo||soundSlots.some((_,i)=>assets[i])||settings.defer!==(card?.config?.settings.defer||false))actions.push(el('p',{className:'warning'},'The startup picture, replacement sounds and early power-on behaviour only change during installation.'))
  if(connected&&card.dir)transfer('Write and verify','FolderSync','primary',async btn=>{
    const original=reviewed
    if(await original.dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Card write access was not granted.')
    const fresh=await readDirectory(original.dir)
    if(!fresh.installed||fresh.pending||fresh.target!==original.target||fresh.config.hash!==original.config.hash||fresh.config.active!==original.config.active||JSON.stringify(fresh.config.settings)!==JSON.stringify(original.config.settings))throw Error('The card changed. Reconnect and review its settings.')
    const {files}=await kit(original.target,null,chosen())
    if(card!==reviewed||!btn.isConnected||!$('modal').open)throw Error('Sync cancelled. Check the connected camera before trying again.')
    await writeCard(original.dir,files,original.target)
    const written=await readDirectory(original.dir)
    if(card!==reviewed)throw Error('The connected card changed. Reconnect to check the copy.')
    finish(written);toast('Verified. Eject before disconnecting. Changes apply at startup.')
  })
  transfer('Download card files','Package',card?.dir?'secondary':'primary',async btn=>{
   if(!select.value)throw Error('Choose the version already installed on your camera.')
   const target=select.value
   const {files}=await kit(target,null,chosen())
   if(card!==reviewed||!btn.isConnected||!$('modal').open)return
   zip(files,target+'-card')
   dialog('Copy the card files',el('p',{},'Extract the ZIP on your computer. Copy the files below to the top folder of the card, replacing the existing copies. Eject safely before disconnecting.'),
    el('code',{},Object.keys(files).join(' · ')),el('p',{},'Reconnect and select the camera folder to check the copy. Changes take effect at the next startup.'),
    button('Verify copied files',async()=>{
     const snapshot=await verificationFolder()
     const fresh=await inspectCard(snapshot.entries)
     if(!fresh.installed||fresh.pending||fresh.target!==target)throw Error('Choose a matching Hackmera card with no pending update.')
     await compareFiles(snapshot,Object.entries(files))
     if(card!==reviewed)throw Error('The connected card changed. Reconnect and review your settings.')
     finish(fresh)
     toast('Copy verified. Eject safely before restarting.')
    },'Check','primary'),button('Done',close,null,'muted'))
  })
  update()
  dialog(connected?'Review sync':'Prepare card files',...actions,...buttons)
 }
 action('sync',sync);action('send',sync);action('update-card',sync)
 const wizard=installer(kit,zip)
 const recovery=restorePage(cameraModule,zip,connect)
 function load(next,keepEdits=false,keepInstaller=false){
  card=next
  if(next?.config)reload(keepEdits)
  else{$('detail').disabled=$('raw').disabled=false;mirror()}
  if(!keepInstaller)wizard.load(next)
  recovery.load(next)
 }
 mirror()
 return {load,mirror,hasEdits,get installTarget(){return wizard.target}}
}
