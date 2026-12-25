import {art,cameraName,palette,validate} from './model.js'
import {button,canvas,close,dialog,drawIcon,el,hex,pick,picture,tool} from './ui.js'

export function editIcon(f,isNew,save){
 const name=el('input',{value:f.name,placeholder:'Simulation name',maxLength:40,ariaLabel:'Simulation name',type:'text'})
 const pad=canvas(256,256),mini=canvas(32,32)
 const label=el('strong'),tip=el('small')
 const preview=el('div',{className:'icon-preview'},mini,el('div',{},label,tip))
 const past=[],future=[]
 let pixels=f.icon.slice(),colour=palette[3],brush=null,x=0,y=0
 const undo=tool('Undo icon edit','Undo2',()=>move(past,future))
 const redo=tool('Redo icon edit','Redo2',()=>move(future,past))
 const accept=button(isNew?'Add simulation':'Save',()=>{
  save(validate({...f,name:name.value,icon:pixels.some(Boolean)?pixels:art(4)}))
  close()
 },'Check','primary')
 function showName(){
  const text=cameraName(name.value.trim())
  accept.disabled=!text
  label.textContent=text.slice(0,18)||'SIMULATION NAME'
  tip.textContent=!pixels.some(Boolean)?'A blank icon uses the standard picture.':
   text.includes('?')?'The camera replaces unsupported characters with ?.':
   text.length>18?'Only the first 18 characters fit on the camera.':'Preview on camera'
 }
 function redraw(){
  drawIcon(pad,pixels)
  drawIcon(mini,pixels.some(Boolean)?pixels:art(4))
  undo.disabled=!past.length
  redo.disabled=!future.length
  showName()
  if(pad.matches(':focus-visible')){
   const ctx=pad.getContext('2d')
   ctx.strokeStyle='#111';ctx.lineWidth=3;ctx.strokeRect(x*16+1.5,y*16+1.5,13,13)
   ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(x*16+1.5,y*16+1.5,13,13)
  }
 }
 function move(from,to){
  if(!from.length)return
  to.push(pixels)
  pixels=from.pop()
  redraw()
 }
 function remember(before){
  if(before.every((p,i)=>p===pixels[i]))return
  past.push(before)
  if(past.length>80)past.shift()
  future.length=0
  redraw()
 }
 function replace(data){
  const before=pixels
  pixels=data
  remember(before)
 }
 pad.className='pad';pad.tabIndex=0
 pad.ariaLabel='16 by 16 icon. Use arrow keys to move, Space to paint and Delete to erase.'
 pad.onfocus=pad.onblur=redraw
 pad.onkeydown=e=>{
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
  if(delta){
   x=Math.min(15,Math.max(0,x+delta[0]))
   y=Math.min(15,Math.max(0,y+delta[1]))
   redraw()
  }else if([' ','Enter','Delete','Backspace'].includes(e.key)){
   const before=pixels.slice()
   pixels[y*16+x]=['Delete','Backspace'].includes(e.key)?null:colour
   remember(before)
  }else return
  e.preventDefault()
 }
 // Join consecutive pointer samples on the 16 × 16 grid so fast strokes have no gaps.
 function draw(e){
  const r=pad.getBoundingClientRect()
  const a=Math.floor(16*(e.clientX-r.left)/r.width),b=Math.floor(16*(e.clientY-r.top)/r.height)
  if(a<0||b<0||a>=16||b>=16){brush.inside=false;return}
  if(!brush.inside){x=a;y=b;brush.inside=true}
  const steps=Math.max(1,Math.abs(a-x),Math.abs(b-y))
  for(let n=1;n<=steps;n++){
   const col=Math.round(x+(a-x)*n/steps),row=Math.round(y+(b-y)*n/steps)
   pixels[row*16+col]=brush.paint
  }
  x=a;y=b;redraw()
 }
 pad.onpointerdown=e=>{
  if(brush||![0,2].includes(e.button))return
  brush={id:e.pointerId,before:pixels.slice(),paint:e.button===2?null:colour}
  pad.setPointerCapture(brush.id);draw(e)
 }
 pad.onpointermove=e=>{if(brush?.id===e.pointerId)draw(e)}
 pad.onlostpointercapture=e=>{
  if(e.pointerId===brush?.id){remember(brush.before);brush=null}
 }
 pad.oncontextmenu=e=>e.preventDefault()
 const paints=el('div',{className:'palette'})
 const select=b=>{
  for(const child of paints.children){
   child.classList.toggle('selected',child===b)
   if(child.tagName==='BUTTON')child.setAttribute('aria-pressed',String(child===b))
  }
 }
 for(const p of palette){
  const b=el('button',{title:p,ariaLabel:p,onclick:()=>{colour=p;select(b)}})
  b.style.background=p;paints.append(b)
 }
 const erase=tool('Eraser','Eraser',()=>{colour=null;select(erase)})
 const colourPick=el('input',{type:'color',value:colour,ariaLabel:'Custom colour',oninput:()=>{colour=colourPick.value;select(colourPick)}})
 paints.append(erase,colourPick);select(paints.children[3])
 const upload=button('Import icon',()=>pick('image/png,image/jpeg,image/webp',async file=>{
  const c=await picture(file,16,16),data=c.getContext('2d').getImageData(0,0,16,16).data
  replace(Array.from({length:256},(_,i)=>data[4*i+3]<120?null:hex(...data.subarray(4*i,4*i+3))))
 }),'Upload')
 name.oninput=showName
 name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)accept.click()}
 const body=el('div',{className:'icon-form'},name,preview,el('div',{className:'pixel'},pad,paints),
  el('div',{className:'row'},upload,button('Clear',()=>replace(Array(256).fill(null)),null,'muted'),el('span',{className:'spacer'}),undo,redo),accept)
 body.onkeydown=e=>{
  if(e.target===name||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='z')return
  e.preventDefault()
  if(e.shiftKey)move(future,past)
  else move(past,future)
 }
 dialog(isNew?'New simulation':'Edit simulation',body)
 redraw()
 name.select()
}
