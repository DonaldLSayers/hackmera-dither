import {controls,adjustmentName,adjustmentValue,grainSizes,pixelSizes,retroModes,retroPalettes,retroGrain,retroOf,withPaletteIcon,cardId,colours,checksum,lookBytes,extraBytes,defaultLook,defaultSettings,starters,stock,film,validate,embed,extract,parseRecipe,namesafe,encodeConfig} from './model.js'
import {$,icon,el,safe,action,button,tool,dialog,close,pick,download,blob,bytes,canvas,drawIcon,toast} from './ui.js'
import {viewer} from './viewer.js'
import {editIcon} from './icon-editor.js'
import {gallery} from './gallery.js'
import {chooseCard,sensor,space,readDirectory,preferFileInput} from './card.js'
import {camera} from './camera.js'
import {manage} from './manage.js'
import {linkedCard} from './linked-card.js'
import {firstBoot} from './first-boot.js'
import {connection} from './connection.js'
import {withCardLock} from './kit.js'

const key='hackmera.1'
function restore(){
 try{
  const json=localStorage.getItem(key)
  if(json){
   const {films,settings,index,cameraBase}=JSON.parse(json)
   if(!Array.isArray(films)||!films.length||!Number.isInteger(index)||!films[index])throw Error()
   delete settings.animation // No longer read by the camera.
   settings.detail??=defaultSettings().detail
   encodeConfig(films,settings)
   const legacy={sunset:1187184936,pine:618059574,silver:1280690115,night:1003502980}
   const library=films.map(f=>withPaletteIcon(validate(f)))
   const keep=library.filter(f=>!legacy[f.id]||extraBytes(f.look).some(Boolean)||checksum(new TextEncoder().encode(JSON.stringify([f.name,f.icon,[...lookBytes(f.look)]])))!==legacy[f.id])
   if(keep.length!==library.length&&!keep.some(f=>f.id==='gameboy')){
    const sample=starters()[0]
    sample.enabled=keep.filter(f=>f.enabled).length<16
    keep.unshift(sample)
   }
   return {films:keep,settings,cameraBase,index:Math.max(0,keep.indexOf(library[index]))}
  }
 }catch{toast('Saved simulations could not be read. The example is open.')}
 return {films:starters(),settings:defaultSettings(),index:0}
}
const state=restore(),{films,settings}=state
const current=()=>films[state.index]
function save(){
 device.mirror()
 const status=$('save-state')
 try{
  localStorage.setItem(key,JSON.stringify(state))
  status.classList.remove('unsaved')
  status.textContent='Saved in this browser'
 }catch{
  status.classList.add('unsaved')
  status.textContent='Unsaved · export before closing'
  toast('Could not save your library in this browser. Export each simulation you want to keep.')
 }
}
function useRecipe(shot){
 const matching=card?.config?.films.find(f=>f.name===shot.name&&JSON.stringify(f.look)===JSON.stringify(shot.look))
 const found=films.findIndex(f=>JSON.stringify(f.look)===JSON.stringify(shot.look))
 if(found!==-1)choose(found)
 else if(matching&&!films.some(f=>cardId(f.id)===cardId(matching.id)))addFilm(structuredClone(matching))
 else addFilm(film(shot.name,4,shot.look))
 toast(shot.legacy?'Loaded the original adjustments with updated grain.':'Loaded the recorded simulation settings.')
}
const view=viewer(current,importFilm,useRecipe,latestRaw,settings)
const past=[],future=[],neutral=defaultLook()
let advanced=false,category='Colour',mixer='red'
function route(){
 const page=['gallery','films','camera','install','restore'].find(p=>location.hash==='#'+p)||'install'
 for(const a of document.querySelectorAll('nav a')){
  const id=a.hash.slice(1)
  $('page-'+id).hidden=page!==id
  if(page===id){a.setAttribute('aria-current','page');document.title=a.textContent+' · Hackmera'}
  else a.removeAttribute('aria-current')
 }
 window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
// Normal home clicks keep the current card and installer in this tab.
// The link itself still opens the site root for a new tab or window.
document.querySelector('.brand').addEventListener('click',event=>{
 if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
 event.preventDefault()
 if(location.href!==event.currentTarget.href)window.history.pushState(null,'',event.currentTarget.href)
 route()
})
route()
function renderList(){
 $('film-count').hidden=!card?.installed
 const selected=new Set(card?.installed?card.config.films.map(f=>cardId(f.id)):[])
 for(const f of films)if(f.enabled)selected.add(cardId(f.id));else selected.delete(cardId(f.id))
 if(card?.installed){
  $('film-count').textContent=selected.size+' / 16 slots for next sync'
 }
 $('library').replaceChildren(...films.map((f,i)=>{
  const select=button(f.name,()=>choose(i),null,'choose')
  select.prepend(drawIcon(canvas(16,16),f.icon))
  select.setAttribute('aria-pressed',String(i===state.index))
  const toggle=tool((f.enabled?'Exclude ':'Include ')+f.name+(f.enabled?' from':' on')+' camera',f.enabled?'Eye':'EyeOff',()=>{
   if(!f.enabled&&selected.size>=16)throw Error('Disable another simulation to make room.')
   f.enabled=!f.enabled;save();renderList()
  })
  toggle.setAttribute('aria-pressed',String(f.enabled))
  return el('div',{className:'filmrow'+(i===state.index?' selected':'')+(!f.enabled?' excluded':'')},select,toggle)
 }))
}
function builtins(){
 const groups=[['builtins','stock'],['settings-filters','settings-stock']]
 function reflect(){
  for(const [,id] of groups){
   $(id+'-count').textContent=settings.stock.filter(Boolean).length+' / '+stock.length
   $(id).querySelectorAll('input').forEach((box,i)=>{box.checked=settings.stock[i]})
  }
 }
 for(const [section,id] of groups){
  $(section).hidden=!card?.installed
  if(!card?.installed){
   $(section).open=false
   $(id).replaceChildren()
   $(id+'-count').textContent=''
   continue
  }
  $(id).replaceChildren(...stock.map((label,i)=>{
   const check=el('input',{type:'checkbox',disabled:i===0,onchange:()=>{
    settings.stock[i]=check.checked
    reflect()
    save()
   }})
   return el('label',{title:i===0?'Normal is the fallback filter.':''},label,check)
  }))
 }
 if(card?.installed)reflect()
}
function choose(index){
 state.index=index
 past.length=future.length=0
 view.edit()
 refresh()
}
function refresh(){
 renderList()
 const f=current()
 $('name').textContent=f.name
 drawIcon($('activeicon'),f.icon)
 adjustments();save();view.render()
}
function history(){
 $('reset').disabled=Object.keys(neutral).every(k=>current().look[k]===neutral[k])
 $('undo').disabled=!past.length;$('redo').disabled=!future.length
}
function paletteIcon(old){
 const f=current(),icon=f.icon
 if(withPaletteIcon(f,old).icon===icon)return
 renderList();drawIcon($('activeicon'),f.icon)
}
function remember(old){
 if(JSON.stringify(old)===JSON.stringify(current().look))return
 past.push({...old});if(past.length>120)past.shift()
 future.length=0;history();save();view.edit()
}
function move(from,to){
 if(!from.length)return
 const old=current().look
 to.push(old);current().look=from.pop();paletteIcon(old)
 adjustments();save();view.edit()
}
action('undo',()=>move(past,future))
action('redo',()=>move(future,past))
action('reset',()=>{
 const old=current().look
 current().look=defaultLook()
 paletteIcon(old);remember(old);adjustments()
 $('adjust-status').textContent='All adjustments reset. Undo to restore them.'
})
window.addEventListener('keydown',e=>{
 if($('page-films').hidden||$('modal').open||!(e.ctrlKey||e.metaKey)||e.target.matches('input[type=number]'))return
 const key=e.key.toLowerCase()
 if(key==='z'||key==='y'){
  e.preventDefault()
  key==='y'||e.shiftKey?move(future,past):move(past,future)
 }
})
function resetButton(k,setDefault){
 const name=adjustmentName(k),value=adjustmentValue(k,neutral[k])
 const reset=tool('Reset '+name+' to '+value,'RotateCcw',()=>{
  setDefault()
  $('adjust-status').textContent=name+' reset to '+value+'.'
 })
 reset.id='reset-'+k
 reset.classList.add('reset-one')
 reset.disabled=current().look[k]===neutral[k]
 return reset
}
function slider(k){
 let [title,min,max]=controls[k]
 const look=current().look
 if(k==='grain')min=0
 const units=k==='exposure'?' (⅓ EV)':k==='lightHue'||k==='shadowHue'?' (15°)':''
 const range=el('input',{type:'range',id:'s-'+k,min,max,value:look[k],ariaLabel:adjustmentName(k)})
 const field=el('input',{type:'number',min,max,ariaLabel:adjustmentName(k)+' value',value:look[k]})
 let previous
 function update(n,typing=false){
  if(!previous)previous={...look}
  const value=Math.min(max,Math.max(min,Math.round(n)))
  range.value=look[k]=value
  if(!typing)field.value=value
  range.setAttribute('aria-valuetext',adjustmentValue(k,value))
  reset.disabled=value===neutral[k]
  const p=t=>100*(t-min)/(max-min)+'%'
  range.style.setProperty('--from',p(Math.min(neutral[k],value)))
  range.style.setProperty('--to',p(Math.max(neutral[k],value)))
  if(typing||value!==previous[k])view.edit()
  else view.render()
 }
 function commit(){
  if(previous)remember(previous)
  previous=null
 }
 function resetValue(){
  update(neutral[k]);commit()
  range.focus({preventScroll:true})
 }
 const reset=resetButton(k,resetValue)
 range.oninput=()=>update(+range.value)
 range.onchange=commit
 field.oninput=()=>{if(field.value!==''&&field.validity.valid)update(field.valueAsNumber,true)}
 field.onblur=()=>{
  update(field.value===''?(previous||look)[k]:field.valueAsNumber)
  commit()
 }
 field.onkeydown=e=>{
  if(e.key==='Escape'){field.value=(previous||look)[k];field.blur()}
  if(e.key==='Enter')field.blur()
 }
 const label=el('label',{htmlFor:range.id,title:'Double-click to reset'},title+units)
 label.ondblclick=range.ondblclick=resetValue
 update(look[k]);previous=null
 return el('div',{className:'slider'},el('div',{className:'row'},label,field,reset),range)
}
function retroPicker(){
 const now=retroOf(current().look)
 const mode=el('select',{id:'retro-mode',ariaLabel:'Texture'},el('option',{value:'',selected:!now},'Film grain'),
  ...retroModes.map((name,i)=>el('option',{value:i,selected:now?.mode===i},name)))
 const set=(grain,size)=>{
  const old={...current().look}
  current().look.grain=grain
  if(size)current().look.size=size
  paletteIcon(old);remember(old);adjustments()
 }
 mode.onchange=()=>{
  if(mode.value==='')return set(0,1)
  const m=+mode.value
  const same=now&&!!now.mode===!!m?now.palette:Math.max(0,retroPalettes(m).findIndex(p=>p.id===(m?'sweetie16':'gb_green')))
  set(retroGrain(m,same),now&&!!now.mode===!!m?0:m?2:4)
 }
 const parts=[el('div',{className:'row'},el('label',{htmlFor:'retro-mode'},'Texture'),mode)]
 if(now){
  const list=retroPalettes(now.mode)
  const palette=el('select',{id:'retro-palette',ariaLabel:'Palette'},...list.map((p,i)=>el('option',{value:i,selected:i===now.palette},p.name)))
  palette.onchange=()=>set(retroGrain(now.mode,+palette.value))
  const swatch=el('div',{className:'retro-swatch',role:'img',ariaLabel:list[now.palette].colours.length+' colours'},
   ...list[now.palette].colours.map(c=>{const i=el('i');i.style.background=c;return i}))
  parts.push(el('div',{className:'row'},el('label',{htmlFor:'retro-palette'},'Palette'),palette),swatch)
 }
 return el('div',{className:'retro'},...parts)
}
function sizes(){
 const retro=retroOf(current().look),names=retro?pixelSizes(retro.mode):grainSizes
 const group=el('div',{className:'sizes',role:'group',ariaLabel:retro?'Pixel size':'Grain size'})
 const reset=resetButton('size',()=>{setSize(neutral.size);group.firstChild.focus({preventScroll:true})})
 function setSize(i){
  const old={...current().look}
  current().look.size=i
  remember(old)
  reset.disabled=i===neutral.size
  for(const [index,b] of [...group.children].entries())b.setAttribute('aria-pressed',String(i===index+1))
 }
 names.forEach((text,i)=>{
  const b=button(text,()=>setSize(i+1),null,'')
  b.setAttribute('aria-pressed',String(current().look.size===i+1))
  group.append(b)
 })
 return el('div',{className:'size-row'},el('span',{},retro?'Pixels':'Size'),group,reset)
}
function adjustments(){
 const adjust=$('adjust')
 const focus=adjust.contains(document.activeElement)?document.activeElement.id:null
 history()
 $('basic').setAttribute('aria-pressed',String(!advanced));$('advanced').setAttribute('aria-pressed',String(advanced))
 const groups={
  'Colour':['vibrance','tint','cool','amber','Channels','red','green','blue'],
  'Light & curve':['exposure','black','white','shadows','mid','highlights','toe','shoulder'],
  'Detail':['sharp','clarity','texture','denoise','vignette'],
  'Split toning':['shadowHue','shadowTone','lightHue','lightTone','balance'],
  'Colour mixer':['Hue','Sat','Lum'].map(s=>mixer+s)
 }
 const list=advanced?groups[category]:['brightness','contrast','saturation','warmth','fade','Grain & dither','retro',...(retroOf(current().look)?[]:['grain']),'size']
 const extra=[]
 if(advanced){
  const select=el('select',{id:'category',ariaLabel:'Advanced group'},...Object.keys(groups).map(g=>el('option',{selected:g===category},g)))
  select.onchange=()=>{category=select.value;adjust.scrollTop=0;adjustments()}
  extra.push(select)
  if(category==='Colour mixer'){
   const palette=['#d34836','#e97b34','#e4c025','#429961','#36bcb5','#397ac7','#8250bd','#cb51a4']
   const swatches=colours.map((c,i)=>{
    const b=button('',()=>{mixer=c;adjustments()},null,'mix')
    b.id='mix-'+c;b.style.background=palette[i];b.title=c;b.ariaLabel=c;b.setAttribute('aria-pressed',String(mixer===c))
    return b
   })
   extra.push(el('div',{className:'mixers'},...swatches),el('strong',{},mixer[0].toUpperCase()+mixer.slice(1)))
  }
 }
 $('adjust').replaceChildren(...extra,...list.map(k=>k==='size'?sizes():k==='retro'?retroPicker():controls[k]?slider(k):el('h2',{},k)))
 if(advanced&&category==='Detail')$('adjust').append(el('p',{},'Negative sharpening softens edges. Noise reduction smooths fine speckles and colour blotches before grain is added.'))
 if(advanced&&category==='Light & curve')$('adjust').append(el('p',{},'Exposure adjusts the developed image. Each step is one third of a stop.'))
 if(advanced&&category==='Split toning')$('adjust').append(el('p',{},'Increase intensity for the hue to show. Each step rotates by 15° from red through green and blue.'))
 if(focus)$(focus)?.focus({preventScroll:true})
}
for(const page of ['basic','advanced'])action(page,()=>{advanced=page==='advanced';$('adjust').scrollTop=0;adjustments()})
function addFilm(f){
 if(films.filter(x=>x.enabled).length>=16)f.enabled=false
 films.push(validate(f));choose(films.length-1)
 if(!f.enabled)toast('Simulation added to the library. It is excluded from the camera.')
}
function edit(f,isNew=false){
 editIcon(f,isNew,edited=>{
  if(isNew)addFilm(edited)
  else {films[state.index]=edited;refresh()}
 })
}
action('add',()=>edit(film('',4),true))
action('icon-edit',()=>edit(current()))
action('rename',()=>edit(current()))
action('more',()=>{
 const f=current()
 const remove=button('Delete simulation',()=>dialog('Delete simulation?',el('p',{},'Remove “'+f.name+'” from this browser? This cannot be undone.'),
  button('Delete',()=>{films.splice(state.index,1);choose(Math.max(0,state.index-1));close()},'Trash2','danger'),button('Cancel',close)),'Trash2','danger')
 remove.disabled=films.length===1
 dialog('Simulation actions',button('Edit name and icon',()=>edit(f),'Pencil'),
  button('Duplicate',()=>edit({...f,name:f.name.slice(0,34)+' copy',id:crypto.randomUUID()},true),'Copy'),
  button('Backup as JSON',()=>{download(JSON.stringify({schema:1,film:f},null,2),namesafe(f.name)+'.json','application/json');close()},'FileJson'),remove)
})
async function exportFilm(simulation){
 const f=validate(simulation)
 const b=await bytes(await blob(drawIcon(canvas(256,256),f.icon)))
 download(embed(b,f),namesafe(f.name)+'.png','image/png')
 toast('Saved the icon and all adjustments in one PNG.')
}
action('export',()=>exportFilm(current()))
async function importFilm(file){
 if(file.size>2e6)throw Error('Simulation files must be under 2 MB.')
 const f=/\.json$/i.test(file.name)?parseRecipe(await file.text()):extract(await bytes(file))
 f.id=crypto.randomUUID()
 addFilm(f)
}
action('import',()=>pick('.png,.json',importFilm))
let card=null
const photos=gallery(async(f,shot,turns)=>{
 await view.loadPhoto(f,turns)
 if(shot?.look)useRecipe(shot)
 location.hash='films'
},connect)
let transfer=null
const transferAccess={
 refresh:(before,next)=>{
  if(before!==card)throw Error('The camera changed. Read the drive again.')
  attach(next,device.hasEdits())
 },
 linked:next=>linking.matches(next),link:()=>care.login(),
 begin(selected,mode='restore'){
  const ready=selected?.dir&&selected===card&&(mode==='install'?!selected.installed:linking.matches(selected))
  if(transfer||care.busy||!ready)throw Error('Check the camera connection and wait for other transfers to finish.')
  transfer=mode
  connectionUI()
 },
 async finish(selected){
  if(card!==selected||!linking.matches(selected))return
  // The Kodak menu does not write a new Hackmera log. Stop automatically
  // treating the last pre-restore startup as a running Hackmera installation.
  try{await linking.forget()}catch{linking.disconnect(selected)}
  if(card===selected)attach(null)
 },
 end(){transfer=null;connectionUI()}
}
window.addEventListener('beforeunload',event=>{
 if(transfer){event.preventDefault();event.returnValue=true}
})
const startupCheck=firstBoot({
 available:()=>!transfer&&!care.busy&&!$('modal').open&&location.hash!=='#restore'&&!card?.installed,
 removed:dir=>{if(card?.dir===dir)attach(null,false,true)},
 detected(next){
  attach(next,device.hasEdits())
  location.hash='install'
 },
 browse:()=>connect('auto',true),refresh:connectionUI
})
// The linked camera acknowledges a configuration at boot. Remember which
// copy we sent, so a return to the previous file is visible even after reload.
async function afterSync(next,keepEdits=false){
 const before=card
 if(linking.matches(before)&&linking.matches(next)){
  const pending=linking.saved.sync
  const sync=next.settingsApplied===false?{
   hash:next.config.hash,previous:pending?.previous??before.config.hash,settings:next.config.settings
  }:null
  if(pending||sync)await linking.configure(before,{sync})
  if(card!==before)throw Error('The camera disconnected. Reconnect to check the sync.')
 }
 attach(next,keepEdits)
}
const device=camera(state,save,builtins,afterSync,connect,transferAccess,startupCheck)
const idle=()=>!startupCheck.active&&!card&&($('wizard').dataset.step==='1'||!!linking.saved?.link)&&!$('modal').open&&!transfer&&
 (location.hash!=='#restore'||!!linking.saved?.link&&!device.restoreActive)
const linking=linkedCard(()=>card,autoConnect,disconnected,connectionUI,idle)
const care=connection(()=>card,linking,next=>attach(next,device.hasEdits()&&(!card?.target||next.target===card.target)),connectionUI,()=>connect(location.hash==='#restore'?'restore':'auto',true))
async function autoConnect(next){
 if(!idle())return
 attach(next,device.hasEdits())
 if(!location.hash&&next.installed)location.hash='install'
 if(next.syncLost)toast('The settings on the camera differ from your last sync. Review them in Overview.')
 else if(!['#install','#restore'].includes(location.hash))toast('Reconnected to Hackmera '+next.target+'.')
 await care.online(next)
}
function disconnected(){
 // Keep the illustrated startup guide visible after unplugging.
 attach(null,false,!$('install-guide').hidden&&$('wizard').dataset.step!=='1')
 if($('update-wait').hidden)toast('Camera disconnected. Your edits are still here.')
}
function connectionUI(){
 const saved=linking.saved
 $('saved-card').hidden=!saved||!!card||startupCheck.active
 $('saved-status').textContent=!saved?'':linking.paused?'Disconnected. Your camera link is saved.':linking.blocked?'Allow folder access again to reconnect.':'Waiting for the saved '+saved.target+' card…'
 $('remember-card').hidden=!linking.canRemember||!card?.installed||card.pending||!card.dir||card.dir===saved?.dir
 care.render()
 const active=document.querySelector('nav a[aria-current]')
 if(active)document.title=active.textContent+' · Hackmera'
 const waiting=!$('update-wait').hidden
 $('page-install').inert=transfer==='restore'
 $('page-restore').inert=transfer==='install'
 $('connect').disabled=transfer||waiting&&!linking.blocked
 if(!card)$('connect').replaceChildren(icon('Usb'),waiting?(linking.blocked?'Allow access':'Disconnected'):saved?'Reconnect':'Connect')
 for(const id of ['sync','send','manage-card','disconnect'])$(id).disabled=transfer||care.busy
 $('disconnect').title=care.busy?'Wait for the transfer to finish':'Disconnect from Hackmera and keep the saved link'
 if(card)headerRefresh()
}
async function rememberCard(){
 await linking.remember(card)
 close()
 toast('Hackmera will check for this card while the app is open.')
}
action('remember-card',rememberCard)
action('saved-reconnect',()=>linking.check(true))
action('forget-card',linking.forget)
function manageCamera(){
 if(transfer)return
 if(care.busy)return care.show()
 const original=card
 manage(original,exportFilm,async(fresh,removed)=>{
  if(card!==original)throw Error('The connected card changed. Reconnect to see the current list.')
  for(const f of films)if(removed.has(cardId(f.id)))f.enabled=false
  await afterSync(fresh,true)
  renderList();save()
 })
}
action('manage-card',manageCamera)
function attach(next,keepEdits=false,keepInstaller=false){
 if(!next||!linking.matches(next))care.reset()
 const expected=linking.matches(next)&&linking.saved.sync
 if(expected&&!next.pending&&!next.restore&&next.config.hash!==expected.hash){
  next.syncLost=next.config.hash===expected.previous?'previous':'different'
  // Only keep the draft as a retry when it belongs to this card and the
  // card reverted to the pre-sync file. No retry writes without review.
  next.keepDraft=next.config.hash===expected.previous&&JSON.stringify(state.cameraBase)===JSON.stringify(expected.settings)
 }
 card=next
 renderList()
 device.load(next,keepEdits,keepInstaller);photos(next);view.setCard(next)
 if(!next?.config)builtins()
 connectionUI()
 if(next)$('connect').replaceChildren(icon('Check'),'Card')
 $('connect').title=next?'Card details, refresh and disconnect':'Connect a camera or choose its card'
 $('card-strip').hidden=!next
 $('on-card').hidden=!next?.config
 $('manage-card').hidden=!next?.config?.films.length
 $('on-card').replaceChildren()
 if(!next)return
 const c=next
 if(c.config){
  const heading=el('div',{className:'card-heading'},el('h2',{},'On camera · '+c.config.films.length))
  if(c.config.films.length)heading.append(button('Manage',manageCamera,null,'muted'))
  $('on-card').append(heading)
  const activeId=c.config.settings.remember?c.config.active:0
  for(const f of c.config.films){
   const b=button(f.name,()=>{
    const found=films.findIndex(x=>cardId(x.id)===cardId(f.id))
    if(found<0)addFilm(structuredClone(f))
    else if(JSON.stringify(films[found].look)===JSON.stringify(f.look))choose(found)
    else dialog('Different local version',el('p',{},'You have an edited copy in this browser. You can keep both.'),
     button('Open local copy',()=>{choose(found);close()}),button('Import card version as a copy',()=>{addFilm({...structuredClone(f),id:crypto.randomUUID()});close()}))
   },null,'card-look')
   b.replaceChildren(drawIcon(canvas(16,16),f.icon),el('span',{},f.name))
   if(cardId(f.id)===activeId){b.append(icon('Check'));b.title='Last selected on camera'}
   $('on-card').append(el('div',{className:'card-entry'},b,tool('Export '+f.name+' from camera as PNG','Download',()=>exportFilm(f))))
  }
 }
}
async function connect(destination='auto',forceInput=card?!card.dir:preferFileInput()){
 let next
 if(transfer||care.busy)throw Error('Wait for the current transfer to finish.')
 const dir=card?.dir
 const refresh=!forceInput&&!!dir&&['gallery','stay'].includes(destination)
 try{next=refresh?await readDirectory(dir):await chooseCard(forceInput)}
 catch(e){
  if(forceInput||refresh)throw e
  return new Promise((resolve,reject)=>{
   const cancel=()=>reject(new DOMException('Cancelled','AbortError'))
   const retry=button('Choose camera folder',async()=>{
    $('modal').removeEventListener('close',cancel)
    close()
    try{resolve(await connect(destination,true))}catch(err){reject(err)}
   },'FolderOpen','primary')
   dialog('Choose the drive another way',el('p',{},'If Chrome says the folder contains system files, use its other folder picker below. Hackmera can still read photos and settings. You’ll copy any changes yourself.'),
    el('p',{},'Chrome may call this “Upload”. Hackmera reads the files on this device.'),retry,button('Cancel',close,null,'muted'))
   $('modal').addEventListener('close',cancel,{once:true})
  })
 }
 if(transfer)throw Error('Wait for the current transfer to finish.')
 attach(next,device.hasEdits()&&(!card?.target||next.target===card.target))
 if(destination==='auto')location.hash=next.restore?'restore':'install'
 if(destination==='gallery')location.hash='gallery'
 if(next.warning&&!next.restore)toast(next.warning)
 if(destination!=='restore'&&linking.matches(next))await care.online(next)
 return card||next
}
async function latestRaw(){
 const dir=card?.dir
 const selected=dir?await readDirectory(dir):card?.raw.length?card:await connect('stay')
 if(!selected.raw.length)throw Error(selected.target==='v012'?'This camera shoots JPEG only. Choose a RAW file from a supported Charmera.':'No RAW photos found. In Date & Time, set Photo Format to RAW + JPG and take a photo before connecting.')
 return selected.raw[0]
}
async function disconnect(forget=false){
 if(care.busy)return care.show()
 const original=card
 await withCardLock(async()=>{
  if(!original||card!==original||care.busy)return
  if(forget)await linking.forget()
  else linking.disconnect(original)
  attach(null)
  if($('modal').open)close()
  if($('update-wait').hidden)toast('Disconnected. Wait for any transfers to finish before unplugging USB-C.')
  if($('update-wait').hidden)$('connect').focus({preventScroll:true})
  else{
   const step=$('update-wait').querySelector('[aria-current="step"]')
   step?.querySelector('h2')?.focus({preventScroll:true})
   step?.scrollIntoView({block:'nearest'})
  }
 })
}
function details(){
 if(care.busy)return care.show()
 if(!card){
  if(location.hash==='#restore'&&!linking.saved?.link)return care.login()
  if(linking.saved)return linking.check(true)
  return care.login()
 }
 const cap=el('input',{type:'number',min:1,max:2048,placeholder:'GB',ariaLabel:'Capacity in GB'})
 const info=[el('p',{},card.target?'Camera build target · '+sensor(card.target)+' / '+card.target+'. The card records the firmware family, not a sensor serial number.':'The card has no confirmed build label.'),
  el('p',{},card.battery?'Battery when '+card.battery.file+' was saved · '+card.battery.bars+' of 3 bars.':'USB disk mode does not provide live battery readings. New camera records can show the bars at capture.'),
  el('p',{},'Space and shot counts are estimates using card capacity, visible file sizes, recent JPEG sizes and the saved RAW setting. Other folders and the camera’s numbering limit can reduce the actual count.')]
 if(card.installed){
  info.unshift(button(linking.matches(card)?'Software and backups':'Link camera',()=>{if(linking.matches(card)){close();care.show()}else care.login()},'Usb','primary'))
  if(card.dir&&!card.pending)info.push(button('Review sync',()=>$('send').click(),'FolderSync'))
 }
 if(card.warning)info.push(el('p',{className:'warning'},card.warning))
 if(!card.volume)info.push(el('div',{className:'row capacity'},cap,button('Estimate space',()=>{
  const n=cap.valueAsNumber
  if(!Number.isFinite(n)||n<1||n>2048)throw Error('Enter capacity in GB.')
  card.volume={capacity:n*1e9,cluster:32768}
  headerRefresh();close()
 })))
 if(!$('remember-card').hidden)info.push(button('Remember this card for automatic reconnection',rememberCard,'Usb'))
 info.push(button(card.dir?'Refresh card':'Reconnect card',async()=>{await connect('stay');close()},'FolderOpen'))
 if(card.installed&&!card.dir&&!card.pending){
  info.push(el('p',{},'To change settings or film simulations, download the card files, copy them beside DCIM and check the copies here.'),
   button('Review sync',()=>$('send').click(),'FolderSync'))
 }
 if(linking.matches(card)&&linking.saved.finish)info.push(button('Disconnect',()=>disconnect(),'X'))
 else info.push(button(linking.saved?'Disconnect and forget card':'Disconnect',()=>disconnect(true),'X'))
 dialog('Camera card',...info)
}
action('connect',details)
action('disconnect',()=>disconnect())
action('quality-help',()=> $('hardware-info').click())
action('settings-connect',async()=>{
 if(!card)return care.login()
 const next=await connect('stay')
 if(!next.installed)location.hash='install'
})
action('choose-card',()=>connect('auto',false))
action('open-once',()=>connect('auto',true))
action('refresh-installed',async()=>{
 const next=await connect('stay')
 if(next.installed&&next.pending)toast('The drive still contains a JH_ update file.')
})
if(preferFileInput()){
 $('open-once').hidden=false
 $('access-info').textContent='On Linux, choose Pictures → Hackmera Camera if you set it up there. This lets Hackmera copy files and detect the camera after installation. If Chrome blocks the drive, use Open folder once and the manual ZIP. Chrome may say “Upload”, but your files stay on this computer.'
}
builtins();refresh();connectionUI();startupCheck.resume()

function headerRefresh(){
 const c=card,version=c.target?(sensor(c.target)+' · '+c.target):c.family?'Likely SP140A':'Unidentified'
 const stats=[el('b',{},version),c.restore?'Check restore':c.installed?'Hackmera '+c.version:c.modified?'Check installation':'No Hackmera record',
  c.photos.length+(c.photos.length===1?' photo':' photos'),c.raw.length+' RAW',c.videos.length+(c.videos.length===1?' video':' videos')]
 const capacity=space(c,c.config?.settings.raw)
 if(capacity){
  stats.push('≈ '+(capacity.free/1e9).toFixed(1)+' GB free')
  if(capacity.shots!=null)stats.push('≈ '+capacity.shots.toLocaleString()+' shots by space')
 }
 if(c.battery)stats.push(c.battery.bars+'/3 bars at '+c.battery.file.replace(/\.jpe?g$/i,''))
 if(!linking.matches(c))stats.push(c.dir?(c.dir===linking.saved?.dir?'Card remembered':'Card access'):'Read only')
 $('card-strip').replaceChildren(...stats.map(item=>el('span',{},item)))
 if(c.installed)$('card-strip').append(care.statusButton(c))
 else if(!$('remember-card').hidden){
  const remember=button('Remember card',rememberCard,null,'remember-link')
  remember.title='Reconnect automatically when this card is available'
  $('card-strip').append(remember)
 }
}
