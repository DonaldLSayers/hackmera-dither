import '@fontsource-variable/inter/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import './install.css'
import {controls,cardId,colours,checksum,lookBytes,extraBytes,defaultLook,defaultSettings,starters,stock,art,palette,film,validate,embed,extract,parseRecipe,namesafe,encodeConfig} from './model.js'
import {$,icon,el,safe,action,button,tool,dialog,close,pick,download,blob,bytes,canvas,picture,hex,drawIcon,toast} from './ui.js'
import {viewer} from './viewer.js'
import {gallery} from './gallery.js'
import {chooseCard,sensor,space,readDirectory} from './card.js'
import {camera} from './camera.js'
import {manage} from './manage.js'
import {linkedCard} from './linked-card.js'
import {linux,companion,connectionHelp} from './connect.js'

const key='hackmera.1'
function restore(){
 try{
  const json=localStorage.getItem(key)
  if(json){
   const {films,settings,index,cameraBase}=JSON.parse(json)
   if(!Array.isArray(films)||!films.length||!Number.isInteger(index)||!films[index])throw Error()
   settings.detail??=defaultSettings().detail
   encodeConfig(films,settings)
   const legacy={sunset:1187184936,pine:618059574,silver:1280690115,night:1003502980}
   const library=films.map(validate)
   const keep=library.filter(f=>!legacy[f.id]||extraBytes(f.look).some(Boolean)||checksum(new TextEncoder().encode(JSON.stringify([f.name,f.icon,[...lookBytes(f.look)]])))!==legacy[f.id])
   if(keep.length!==library.length&&!keep.some(f=>f.id==='tryx400')){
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
 try{localStorage.setItem(key,JSON.stringify(state))}
 catch{toast('This browser blocked storage. Export a simulation before closing.')}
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
const past=[],future=[]
let advanced=false,category='Colour',mixer='red'
function route(){
 const page=['gallery','films','camera','install'].find(p=>location.hash==='#'+p)||'install'
 if(page!=='films')view.stop()
 for(const a of document.querySelectorAll('nav a')){
  const id=a.hash.slice(1)
  $('page-'+id).hidden=page!==id
  if(page===id){a.setAttribute('aria-current','page');document.title=a.textContent+' · Hackmera'}
  else a.removeAttribute('aria-current')
 }
 window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
route()
function renderList(){
 const active=films.filter(f=>f.enabled).length
 $('film-count').textContent=active+' of 16 simulations enabled'
 $('library').replaceChildren(...films.map((f,i)=>{
  const select=button(f.name,()=>choose(i),null,'choose')
  select.prepend(drawIcon(canvas(16,16),f.icon))
  select.setAttribute('aria-pressed',String(i===state.index))
  const toggle=tool((f.enabled?'Exclude ':'Include ')+f.name+(f.enabled?' from':' on')+' camera',f.enabled?'Eye':'EyeOff',()=>{
   if(!f.enabled&&active===16)throw Error('Disable another simulation to make room.')
   f.enabled=!f.enabled;save();renderList()
  })
  toggle.setAttribute('aria-pressed',String(f.enabled))
  return el('div',{className:'filmrow'+(i===state.index?' selected':'')+(!f.enabled?' excluded':'')},select,toggle)
 }))
}
function builtins(){
 $('stock-count').textContent=settings.stock.filter(Boolean).length+' / '+stock.length
 $('stock').replaceChildren(...stock.map((label,i)=>{
  const check=el('input',{type:'checkbox',checked:settings.stock[i],disabled:i===0,onchange:()=>{
   settings.stock[i]=check.checked;save();$('stock-count').textContent=settings.stock.filter(Boolean).length+' / '+stock.length
  }})
  return el('label',{title:i===0?'Normal is the fallback filter.':''},label,check)
 }))
}
function choose(index){
 state.index=index
 past.length=future.length=0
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
 $('undo').disabled=!past.length;$('redo').disabled=!future.length
}
function remember(old){
 if(JSON.stringify(old)===JSON.stringify(current().look))return
 past.push({...old});if(past.length>120)past.shift()
 future.length=0;history();save()
}
function move(from,to){
 if(!from.length)return
 to.push(current().look);current().look=from.pop()
 adjustments();save();view.render()
}
action('undo',()=>move(past,future))
action('redo',()=>move(future,past))
action('reset',()=>{const old=current().look;current().look=defaultLook();remember(old);adjustments();view.render()})
window.addEventListener('keydown',e=>{
 if(!$('page-films').hidden&&!$('modal').open&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input[type=number]')){
  e.preventDefault();e.shiftKey?move(future,past):move(past,future)
 }
})
function slider(k){
 const [title,min,max]=controls[k],look=current().look
 const units=k==='exposure'?' (⅓ EV)':k==='lightHue'||k==='shadowHue'?' (15°)':''
 const range=el('input',{type:'range',id:'s-'+k,min,max,value:look[k]})
 const field=el('input',{type:'number',min,max,ariaLabel:title+' value',value:look[k]})
 let previous={...look}
 function update(n){
  const value=Math.min(max,Math.max(min,Math.round(n)))
  range.value=field.value=look[k]=value
  const p=t=>100*(t-min)/(max-min)+'%'
  range.style.setProperty('--from',p(Math.min(0,value)))
  range.style.setProperty('--to',p(Math.max(0,value)))
  view.render()
 }
 function commit(){remember(previous);previous={...look}}
 range.oninput=()=>update(+range.value)
 range.onchange=commit
 range.onkeydown=()=>{previous={...look}}
 range.onpointerdown=()=>{previous={...look}}
 field.onchange=()=>{previous={...look};update(field.value===''?look[k]:+field.value);commit()}
 field.onkeydown=e=>{if(e.key==='Enter')field.blur()}
 const label=el('label',{htmlFor:range.id,title:'Double-click to reset'},title+units)
 label.ondblclick=range.ondblclick=()=>{previous={...look};update(defaultLook()[k]);commit()}
 update(look[k])
 return el('div',{className:'slider'},el('div',{className:'row'},label,field),range)
}
function sizes(){
 const group=el('div',{className:'sizes',role:'group',ariaLabel:'Grain size'})
 for(let i=1;i<=4;i++){
  const b=button(['Fine','Soft','Bold','Coarse'][i-1],()=>{
   const old={...current().look}
   current().look.size=i;remember(old);view.render()
   for(const child of group.children)child.setAttribute('aria-pressed',String(b===child))
  },null,'')
  b.setAttribute('aria-pressed',String(current().look.size===i))
  group.append(b)
 }
 return el('div',{className:'size-row'},el('span',{},'Size'),group)
}
function adjustments(){
 history()
 $('basic').setAttribute('aria-pressed',String(!advanced));$('advanced').setAttribute('aria-pressed',String(advanced))
 const groups={
  'Colour':['vibrance','tint','cool','amber','Channels','red','green','blue'],
  'Light & curve':['exposure','black','white','shadows','mid','highlights','toe','shoulder'],
  'Detail':['sharp','clarity','texture','denoise','vignette'],
  'Split toning':['shadowHue','shadowTone','lightHue','lightTone','balance'],
  'Colour mixer':['Hue','Sat','Lum'].map(s=>mixer+s)
 }
 const list=advanced?groups[category]:['brightness','contrast','saturation','warmth','fade','Grain','grain','size']
 const extra=[]
 if(advanced){
  const select=el('select',{id:'category',ariaLabel:'Advanced group'},...Object.keys(groups).map(g=>el('option',{selected:g===category},g)))
  select.onchange=()=>{category=select.value;adjustments()}
  extra.push(select)
  if(category==='Colour mixer'){
   const palette=['#d34836','#e97b34','#e4c025','#429961','#36bcb5','#397ac7','#8250bd','#cb51a4']
   const swatches=colours.map((c,i)=>{
    const b=button('',()=>{mixer=c;adjustments()},null,'mix')
    b.style.background=palette[i];b.title=c;b.ariaLabel=c;b.setAttribute('aria-pressed',String(mixer===c))
    return b
   })
   extra.push(el('div',{className:'mixers'},...swatches),el('strong',{},mixer[0].toUpperCase()+mixer.slice(1)))
  }
 }
 $('adjust').replaceChildren(...extra,...list.map(k=>k==='size'?sizes():controls[k]?slider(k):el('h3',{},k)))
 if(advanced&&category==='Detail')$('adjust').append(el('p',{},'Negative sharpening softens edges. Noise reduction smooths fine speckles and colour blotches before grain is added.'))
 if(advanced&&category==='Light & curve')$('adjust').append(el('p',{},'Exposure adjusts the developed image. Each step is one third of a stop.'))
 if(advanced&&category==='Split toning')$('adjust').append(el('p',{},'Increase intensity for the hue to show. Each step rotates by 15° from red through green and blue.'))
}
for(const page of ['basic','advanced'])action(page,()=>{advanced=page==='advanced';adjustments()})
function addFilm(f){
 if(films.filter(x=>x.enabled).length>=16)f.enabled=false
 films.push(validate(f));choose(films.length-1)
 if(!f.enabled)toast('Simulation added to the library. It is excluded from the camera.')
}
function edit(f,isNew=false){
 const name=el('input',{value:f.name,placeholder:'Simulation name',maxLength:40,ariaLabel:'Simulation name',type:'text'})
 let pixels=f.icon.slice(),colour=palette[3],brush=null
 const pad=canvas(256,256);pad.className='pad';pad.ariaLabel='16 by 16 pixel editor'
 const redraw=()=>drawIcon(pad,pixels)
 redraw()
 const draw=e=>{
  const r=pad.getBoundingClientRect(),x=Math.floor(16*(e.clientX-r.left)/r.width),y=Math.floor(16*(e.clientY-r.top)/r.height)
  if(x>=0&&y>=0&&x<16&&y<16){pixels[y*16+x]=e.buttons===2?null:colour;redraw()}
 }
 pad.onpointerdown=e=>{brush=e.pointerId;pad.setPointerCapture(brush);draw(e)}
 pad.onpointermove=e=>{if(brush===e.pointerId)draw(e)}
 pad.onlostpointercapture=()=>{brush=null};pad.oncontextmenu=e=>e.preventDefault()
 const paints=el('div',{className:'palette'})
 const select=b=>{for(const child of paints.children)child.setAttribute('aria-pressed',String(child===b))}
 for(const p of palette){
  const b=el('button',{title:p,ariaLabel:p,onclick:()=>{colour=p;select(b)}})
  b.style.background=p;paints.append(b)
 }
 const erase=tool('Eraser','Eraser',()=>{colour=null;select(erase)})
 const colourPick=el('input',{type:'color',value:colour,ariaLabel:'Custom colour',oninput:()=>{colour=colourPick.value;select(colourPick)}})
 paints.append(erase,colourPick);select(paints.children[3])
 const upload=button('Upload icon',()=>pick('image/png,image/jpeg,image/webp',async file=>{
  const c=await picture(file,16,16),data=c.getContext('2d').getImageData(0,0,16,16).data
  pixels=Array.from({length:256},(_,i)=>data[4*i+3]<120?null:hex(...data.subarray(4*i,4*i+3)))
  redraw()
 }),'Upload')
 const accept=button(isNew?'Add simulation':'Save',()=>{
  const edited=validate({...f,name:name.value,icon:pixels.some(Boolean)?pixels:art(4)})
  if(isNew)addFilm(edited)
  else {films[state.index]=edited;refresh()}
  close()
 },'Check','primary')
 name.onkeydown=e=>{if(e.key==='Enter')accept.click()}
 dialog(isNew?'New simulation':'Edit simulation',name,el('p',{},'The camera displays the first 18 characters in uppercase.'),el('div',{className:'pixel'},pad,paints),
  el('div',{className:'row'},upload,button('Clear',()=>{pixels.fill(null);redraw()},null,'muted'),el('span',{className:'spacer'}),accept))
 name.select()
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
const photos=gallery(async(f,shot)=>{
 await view.loadPhoto(f)
 if(shot?.look)useRecipe(shot)
 location.hash='films'
},connect)
const device=camera(state,save,builtins,attach)
const idle=()=>!card&&!$('step-0').hidden&&!$('modal').open
const usb=companion(()=>card,autoConnect,disconnected,connectionUI,idle)
const linking=linkedCard(()=>card,autoConnect,disconnected,connectionUI,()=>!usb.running&&idle())
function autoConnect(next){
 if(!idle())return
 attach(next,device.hasEdits())
 if(!location.hash&&next.installed&&!next.pending)location.hash='gallery'
 toast(next.warning||(next.installed?'Connected to Hackmera '+next.target+'.':'Charmera connected. Check the original software before installing.'))
}
function disconnected(){
 // USB ejection is part of the transfer procedure. Keep its verification
 // state and reference bytes even while the drive is absent.
 attach(null,false,!$('step-nav').hidden)
 toast('Camera disconnected. Your edits are still here.')
}
function connectionUI(){
 const saved=linking.saved
 $('saved-card').hidden=!saved||!!card||usb.running
 $('usb-status').hidden=!usb.running||!!card
 $('usb-status').textContent=usb.status
 $('direct-usb').hidden=!!window.showDirectoryPicker||!linux||usb.running
 $('installed-usb').hidden=!!card?.dir||!linux||usb.running
 $('saved-status').textContent=!saved?'':linking.blocked?'Allow folder access again to reconnect.':'Waiting for the saved '+saved.target+' card…'
 $('remember-card').hidden=!linking.canRemember||!card?.installed||card.pending||!card.dir||card.dir.remote||card.dir===saved?.dir
}
async function rememberCard(){
 await linking.remember(card)
 close()
 toast('Hackmera will check for this card while the app is open.')
}
action('remember-card',rememberCard)
action('direct-usb',connectionHelp)
action('installed-usb',connectionHelp)
action('saved-reconnect',()=>linking.check(true))
action('forget-card',linking.forget)
function manageCamera(){
 const original=card
 manage(original,exportFilm,(fresh,removed)=>{
  if(card!==original)throw Error('The connected card changed. Reconnect to see the current list.')
  for(const f of films)if(removed.has(cardId(f.id)))f.enabled=false
  attach(fresh,true)
  renderList();save()
 })
}
action('manage-card',manageCamera)
function attach(next,keepEdits=false,keepInstaller=false){
 card=next
 device.load(next,keepEdits,keepInstaller);photos(next)
 connectionUI()
 $('connect').replaceChildren(icon(next?'Check':'Usb'),next?'Card':'Connect')
 $('card-strip').hidden=!next
 $('on-card').hidden=!next?.config
 $('manage-card').hidden=!next?.config?.films.length
 $('on-card').replaceChildren()
 if(!next)return
 headerRefresh()
 const c=next
 if(c.config){
  const heading=el('div',{className:'card-heading'},el('h3',{},'On camera · '+c.config.films.length))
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
async function connect(destination='auto',forceInput=false){
 let next
 const dir=card?.dir||card?.usb
 const refresh=!forceInput&&!!dir&&['gallery','stay'].includes(destination)
 try{
  if(usb.running&&destination==='finish'&&!forceInput)next=await usb.open()
  else next=refresh?await readDirectory(dir):await chooseCard(forceInput)
 }
 catch(e){
  if(e.name==='AbortError'||forceInput||refresh||!window.showDirectoryPicker&&!usb.running)throw e
  return new Promise((resolve,reject)=>{
   const cancel=()=>reject(new DOMException('Cancelled','AbortError'))
   const retry=button('Open read-only folder',async()=>{
    $('modal').removeEventListener('close',cancel)
    close()
    try{resolve(await connect(destination,true))}catch(err){reject(err)}
   },'FolderOpen','primary')
   dialog('Choose the camera folder',el('p',{},e.message),retry)
   $('modal').addEventListener('close',cancel,{once:true})
  })
 }
 if(destination==='finish'&&!next.installed)throw Error('No successful Hackmera startup found. Check the card and the startup log before removing any files.')
 attach(next,device.hasEdits()&&(!card?.target||next.target===card.target))
 if(destination==='auto')location.hash=next.installed&&!next.pending?'gallery':'install'
 if(destination==='finish')location.hash='install'
 if(destination==='gallery')location.hash='gallery'
 if(next.warning)toast(next.warning)
 return next
}
async function latestRaw(){
 const dir=card?.dir||card?.usb
 const selected=dir?await readDirectory(dir):card?.raw.length?card:await connect('stay')
 if(!selected.raw.length)throw Error('No Charmera RAW files found. Choose the top folder of the card, its RAW folder, or a single DNG.')
 return selected.raw[0]
}
function details(){
 if(!card)return connect()
 const cap=el('input',{type:'number',min:1,max:2048,placeholder:'GB',ariaLabel:'Capacity in GB'})
 const info=[el('p',{},card.usbTarget?'The connected camera reports Hackmera '+card.usbTarget+' · '+sensor(card.usbTarget)+'.':card.target?'Camera build target · '+sensor(card.target)+' / '+card.target+'. The card records the firmware family, not a sensor serial number.':'The card has no confirmed build label.'),
  el('p',{},card.battery?(card.battery.atConnection?'Battery when USB connected':'Battery when '+card.battery.file+' was saved')+' · '+card.battery.bars+' of 3 bars.':'USB disk mode does not provide live battery readings. New camera records can show the bars at capture.'),
  el('p',{},card.usb?'Linux reported the free space when this card was read. The shot estimate uses recent JPEG sizes and the RAW setting.':'Space and shot counts are estimates using card capacity, visible file sizes, recent JPEG sizes and the saved RAW setting. Other folders and the camera’s numbering limit can reduce the actual count.')]
 if(card.warning)info.push(el('p',{className:'warning'},card.warning))
 if(card.installed&&!card.dir&&linux&&!usb.running)info.push(button('Direct USB sync on Linux',connectionHelp,'Usb'))
 if(!card.volume)info.push(el('div',{className:'row capacity'},cap,button('Estimate space',()=>{
  const n=cap.valueAsNumber
  if(!Number.isFinite(n)||n<1||n>2048)throw Error('Enter capacity in GB.')
  card.volume={capacity:n*1e9,cluster:32768}
  headerRefresh();close()
 })))
 if(!$('remember-card').hidden)info.push(button('Remember this card for automatic reconnection',rememberCard,'Usb'))
 if(linking.saved)info.push(button('Forget saved card',async()=>{await linking.forget();close()}))
 info.push(button(card.dir||card.usb?'Refresh card':'Reconnect card',async()=>{await connect('stay');close()},'FolderOpen'))
 if(window.showDirectoryPicker)info.push(button('Open read-only folder',async()=>{await connect('stay',true);close()}))
 info.push(button(linking.saved&&!usb.running?'Disconnect and forget card':'Disconnect',async()=>{if(!usb.running)await linking.forget();usb.stop();attach(null);close()},'X'))
 dialog('Camera card',...info)
}
action('connect',details)
action('choose-card',()=>connect())
action('finish-card',()=>connect('finish'))
builtins();refresh();connectionUI()

function headerRefresh(){
 const c=card,target=c.usbTarget||c.target,version=target?(sensor(target)+' · '+target):c.family?'Likely SP140A':'Unidentified'
 const stats=[el('b',{},version),c.installed?'Hackmera '+c.version:c.modified?'Check installation':'No Hackmera record',
  c.photos.length+' photos',c.raw.length+' RAW',c.videos.length+' videos']
 const capacity=space(c,c.config?.settings.raw)
 if(capacity){
  stats.push((c.usb?'':'≈ ')+(capacity.free/1e9).toFixed(1)+' GB free')
  if(capacity.shots!=null)stats.push('≈ '+capacity.shots.toLocaleString()+' shots by space')
 }
 if(c.battery)stats.push(c.battery.bars+'/3 bars at '+(c.battery.atConnection?'USB connection':c.battery.file.replace(/\.jpe?g$/i,'')))
 stats.push(c.dir?.remote?'USB sync':c.dir?'Card access':'Read only')
 $('card-strip').replaceChildren(...stats.map(item=>el('span',{},item)))
}
