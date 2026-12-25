import '@fontsource-variable/inter/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import {controls,defaultLook,defaultSettings,starters,stock,art,palette,film,validate,embed,extract,parseRecipe,namesafe,encodeConfig} from './model.js'
import {$,el,safe,action,button,tool,dialog,close,pick,download,blob,bytes,canvas,picture,hex,drawIcon,toast} from './ui.js'
import {viewer} from './viewer.js'
import {camera} from './camera.js'

const key='hackmera.1'
function restore(){
 try{
  const json=localStorage.getItem(key)
  if(json){
   const {films,settings,index}=JSON.parse(json)
   if(!Array.isArray(films)||!films.length||!Number.isInteger(index)||!films[index])throw Error()
   encodeConfig(films,settings)
   return {films:films.map(validate),settings,index}
  }
 }catch{toast('Saved films could not be read. The starter set is open.')}
 return {films:starters(),settings:defaultSettings(),index:0}
}
const state=restore(),{films,settings}=state
const current=()=>films[state.index]
function save(){
 try{localStorage.setItem(key,JSON.stringify(state))}
 catch{toast('This browser blocked storage. Export a film before closing.')}
}
const view=viewer(current,importFilm,shot=>{
 const found=films.findIndex(f=>JSON.stringify(f.look)===JSON.stringify(shot.look))
 if(found!==-1)choose(found)
 else addFilm(film(shot.name,4,shot.look))
 toast('Using the exact film settings from the DNG.')
})
const past=[],future=[]
let advanced=false
function route(){
 const page=['films','camera','install'].find(p=>location.hash==='#'+p)||'films'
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
 $('film-count').textContent=active+' of 16 films enabled'
 $('library').replaceChildren(...films.map((f,i)=>{
  const select=button(f.name,()=>choose(i),null,'choose')
  select.prepend(drawIcon(canvas(16,16),f.icon))
  select.setAttribute('aria-pressed',String(i===state.index))
  const toggle=tool((f.enabled?'Exclude ':'Include ')+f.name+(f.enabled?' from':' on')+' camera',f.enabled?'Eye':'EyeOff',()=>{
   if(!f.enabled&&active===16)throw Error('Disable another film to make room.')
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
 const label=el('label',{htmlFor:range.id,title:'Double-click to reset'},title)
 label.ondblclick=range.ondblclick=()=>{previous={...look};update(defaultLook()[k]);commit()}
 update(look[k])
 return el('div',{className:'slider'},el('div',{className:'row'},label,field),range)
}
function sizes(){
 const group=el('div',{className:'sizes',role:'group',ariaLabel:'Grain size'})
 for(let i=1;i<=4;i++){
  const b=button((1<<(i-1))+' px',()=>{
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
 const list=advanced?['shadows','highlights','vignette','Colour balance','tint','cool','amber','Channels','red','green','blue']:['brightness','contrast','saturation','warmth','fade','Grain','grain','size']
 $('adjust').replaceChildren(...list.map(k=>k==='size'?sizes():controls[k]?slider(k):el('h3',{},k)))
}
for(const page of ['basic','advanced'])action(page,()=>{advanced=page==='advanced';adjustments()})
function addFilm(f){
 if(films.filter(x=>x.enabled).length>=16)f.enabled=false
 films.push(validate(f));choose(films.length-1)
 if(!f.enabled)toast('Film added to the library. It is excluded from the camera.')
}
function edit(f,isNew=false){
 const name=el('input',{value:f.name,placeholder:'Film name',maxLength:40,ariaLabel:'Film name',type:'text'})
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
 const accept=button(isNew?'Add film':'Save',()=>{
  const edited=validate({...f,name:name.value,icon:pixels.some(Boolean)?pixels:art(4)})
  if(isNew)addFilm(edited)
  else {films[state.index]=edited;refresh()}
  close()
 },'Check','primary')
 name.onkeydown=e=>{if(e.key==='Enter')accept.click()}
 dialog(isNew?'New film':'Edit film',name,el('p',{},'The camera displays the first 18 characters in uppercase.'),el('div',{className:'pixel'},pad,paints),
  el('div',{className:'row'},upload,button('Clear',()=>{pixels.fill(null);redraw()},null,'muted'),el('span',{className:'spacer'}),accept))
 name.select()
}
action('add',()=>edit(film('',4),true))
action('icon-edit',()=>edit(current()))
action('rename',()=>edit(current()))
action('more',()=>{
 const f=current()
 const remove=button('Delete film',()=>dialog('Delete film?',el('p',{},'Remove “'+f.name+'” from this browser? This cannot be undone.'),
  button('Delete',()=>{films.splice(state.index,1);choose(Math.max(0,state.index-1));close()},'Trash2','danger'),button('Cancel',close)),'Trash2','danger')
 remove.disabled=films.length===1
 dialog('Film actions',button('Edit name and icon',()=>edit(f),'Pencil'),
  button('Duplicate',()=>edit({...f,name:f.name.slice(0,34)+' copy',id:crypto.randomUUID()},true),'Copy'),
  button('Backup as JSON',()=>{download(JSON.stringify({schema:1,film:f},null,2),namesafe(f.name)+'.json','application/json');close()},'FileJson'),remove)
})
action('export',async()=>{
 const f=validate(current())
 const b=await bytes(await blob(drawIcon(canvas(256,256),f.icon)))
 download(embed(b,f),namesafe(f.name)+'.png','image/png')
 toast('Saved the icon and all adjustments in one PNG.')
})
async function importFilm(file){
 if(file.size>2e6)throw Error('Film files must be under 2 MB.')
 const f=/\.json$/i.test(file.name)?parseRecipe(await file.text()):extract(await bytes(file))
 f.id=crypto.randomUUID()
 addFilm(f)
}
action('import',()=>pick('.png,.json',importFilm))
camera(state,save)
builtins();refresh()
