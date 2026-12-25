import {makeEngine,decodeRaw} from './engine.js'
import {defaultLook,adjustmentName,adjustmentValue} from './model.js'
import {sensor} from './card.js'
import {$,el,safe,action,button,download,bytes,canvas,drawCover} from './ui.js'

const format=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(2)+' MB'
const isRaw=f=>!/\.jpe?g$/i.test(f.name)
// Read bounded EXIF directories only. Charmera uses ':' between date and time.
export function exif(b){
 const result={},v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 try{
  if(v.getUint16(0)!==0xffd8)return result
  for(let p=2;p+10<b.length;){
   const code=v.getUint16(p),len=v.getUint16(p+2)
   if(code===0xffda||len<2||p+len+2>b.length)break
   if(code===0xffe1&&v.getUint32(p+4)===0x45786966){
    const t=p+10,le=v.getUint16(t)===0x4949
    const u16=i=>v.getUint16(i,le),u32=i=>v.getUint32(i,le)
    const bound=p+len+2
    function read(i,nested=false){
     if(i<t+8||i+2>bound)return
     const count=Math.min(128,u16(i))
     for(let k=i+2;k+12<=bound&&k<i+2+12*count;k+=12){
      const tag=u16(k),type=u16(k+2),size=u32(k+4),addr=t+u32(k+8)
      if(tag===34665&&!nested){read(addr,true);continue}
      const field=({271:'Make',272:'Model',306:'Camera clock',36867:'Camera clock',34855:'ISO',33434:'Shutter',33437:'Aperture',37386:'Focal length'})[tag]
      if(!field)continue
      if(type===2&&size>4&&size<=128&&addr+size<=bound){
       const value=new TextDecoder().decode(b.subarray(addr,addr+size)).split('\0')[0].trim()
       if(value)result[field]=value.replace(/^(\d{4}):(\d\d):(\d\d)[: ]/,'$1-$2-$3 ')
      }else if(type===3&&size===1&&tag===34855&&u16(k+8))result[field]=u16(k+8)
      else if(type===5&&size===1&&addr+8<=bound&&u32(addr+4)){
       const x=u32(addr)/u32(addr+4)
       if(x>0)result[field]=tag===33434?(x<1?'1/'+Math.round(1/x):x)+' s':tag===33437?'ƒ/'+x:x+' mm'
      }
     }
    }
    if(u16(t+2)===42)read(t+u32(t+4))
    break
   }
   p+=len+2
  }
 }catch{}
 return result
}
let engine
async function render(f,meta,small=false){
 if(f.size>(isRaw(f)?8:30)*1024*1024)throw Error('File too large for the preview.')
 let img
 if(isRaw(f)){
  engine??=fetch('/kit/film.wasm').then(r=>r.arrayBuffer()).then(makeEngine)
  const e=await engine,raw=decodeRaw(await bytes(f)),shot=meta.shot
  const w=shot?.width||960
  e.raw(raw,w)
  img=canvas(w,w*3/4)
  img.getContext('2d').putImageData(new ImageData(e.render(shot?.look,false,shot?.legacy),w,img.height),0,0)
 }else img=await createImageBitmap(f)
 const c=canvas(small?300:img.width,small?225:img.height)
 drawCover(c,img);img.close?.()
 return c
}
function table(data){
 return el('dl',{},...Object.entries(data).filter(([,v])=>v!=null).flatMap(([k,v])=>[el('dt',{},k),el('dd',{},String(v))]))
}
export function gallery(openInEditor,connect){
 const grid=$('grid'),box=$('lightbox'),search=$('gallery-search'),empty=$('media-empty')
 let card,files=[],raw=false,page=0,request=0,index=0,queue=[],workers=0
 const observer=new IntersectionObserver(events=>{
  for(const entry of events)if(entry.isIntersecting){
   observer.unobserve(entry.target)
   queue.push(entry.target)
  }
  drain()
 },{rootMargin:'320px'})
 async function drain(){
  if(workers>=3)return
  workers++
  while(queue.length){
   const node=queue.shift(),stamp=page
   if(!node.isConnected)continue
   const {file}=node,slot=node.firstChild
   try{
    const meta=await card.metadata(file)
    if(page!==stamp)continue
    node.lastChild.textContent=meta.label
    const image=await render(raw&&meta.paired?meta.paired:file,meta,true)
    if(page===stamp)slot.replaceChildren(image)
   }catch{slot.textContent='Preview unavailable';if(node.lastChild.textContent==='…')node.lastChild.textContent='Metadata unavailable'}
  }
  workers--
 }
 function display(){
  page++;queue=[];observer.disconnect();grid.replaceChildren()
  $('raw-tab').setAttribute('aria-pressed',String(raw))
  $('jpeg-tab').setAttribute('aria-pressed',String(!raw))
  const photos=card?.photos||[],negatives=card?.raw||[]
  $('jpeg-tab').textContent='JPEG · '+photos.length
  $('raw-tab').textContent='RAW · '+negatives.length
  $('gallery-start').hidden=!!card
  $('file-types').hidden=$('gallery-connect').hidden=!card
  $('gallery-connect').querySelector('span').textContent=card?.dir?'Refresh card':'Reconnect card'
  search.hidden=!card||!photos.length&&!negatives.length
  const query=search.value.trim().toLowerCase()
  const all=raw?negatives:photos
  files=query?all.filter(f=>f.name.toLowerCase().includes(query)):all
  empty.hidden=!card||!!files.length
  if(!empty.hidden){
   const message=!raw?'No JPEGs in this folder.':card.target==='v012'?'This camera supports JPEG only.':card.installed?'Turn on RAW + JPEG in Camera and sync to save a DNG with future photos.':'RAW capture needs Hackmera on a supported camera.'
   empty.replaceChildren(el('h2',{},query?'No matches':raw?'No RAW photos':'No JPEG photos'),
    el('p',{},query?'Try a different filename or photo number.':message))
   if(query)empty.append(button('Clear search',()=>{search.value='';display();search.focus()}))
   else if(raw&&card.installed&&card.target==='v008')empty.append(button('Camera settings',()=>{location.hash='camera'}))
   if(!query&&(raw?photos:negatives).length)empty.append(button(raw?'View JPEGs':'View RAW photos',()=>{raw=!raw;display()}))
  }
  function batch(){
   const start=grid.childElementCount
   for(let i=start;i<Math.min(files.length,start+80);i++){
    const f=files[i]
    const b=button('',()=>show(i),null,'tile')
    b.file=f
    b.replaceChildren(el('span',{className:'thumb'}),el('strong',{},f.name),el('span',{className:'sub'},'…'))
    grid.append(b);observer.observe(b)
   }
   if(grid.childElementCount<files.length){
    const more=button('Show more',()=>{more.remove();batch()},null,'secondary')
    grid.append(more)
   }
  }
  batch()
 }
 function redraw(next){
  const refresh=card&&next&&card.target===next.target
  box.close();card=next
  if(!refresh)search.value=''
  raw=!!next&&(refresh?raw:!next.photos.length&&!!next.raw.length)
  display()
 }
 function adjacent(d){if(index+d>=0&&index+d<files.length)show(index+d)}
 async function show(i){
  index=i
  const token=++request,f=files[i],source=card
  const previous=button('←',()=>adjacent(-1),null,'icon'),next=button('→',()=>adjacent(1),null,'icon')
  previous.ariaLabel='Previous photo';next.ariaLabel='Next photo'
  previous.disabled=i===0;next.disabled=i===files.length-1
  const exit=button('',()=>box.close(),'X','icon')
  exit.ariaLabel='Close photo'
  const frame=el('div',{className:'frame'},'Loading…')
  const info=el('aside',{className:'metadata'})
  const zoom=button('100%',()=>setScale(scale?0:1),'ZoomIn','secondary')
  const full=button('',async()=>document.fullscreenElement?document.exitFullscreen():$('expanded').requestFullscreen(),'Scan','icon')
  full.ariaLabel='Fullscreen';full.hidden=!document.fullscreenEnabled
  const plus=button('+',()=>setScale(Math.min(4,scale?scale*2:2)),null,'icon')
  plus.ariaLabel='Zoom in'
  const minus=button('−',()=>setScale(scale>1?scale/2:0),null,'icon')
  minus.ariaLabel='Zoom out'
  zoom.disabled=minus.disabled=plus.disabled=true
  for(const b of [previous,next,full,plus,minus,exit])b.title=b.ariaLabel
  zoom.title='View at actual size'
  const title=el('div',{className:'row photo-bar'},previous,el('small',{},(i+1)+' / '+files.length),next,
   el('strong',{},f.name),el('span',{className:'spacer'}),minus,zoom,plus,full,exit)
  const downloadFile=button('Download original',()=>download(f,f.name),'Download')
  const tools=el('div',{className:'photo-buttons'},downloadFile)
  const expanded=el('div',{id:'expanded'},title,el('div',{className:'photo-body'},frame,info))
  const focused=document.activeElement?.getAttribute('aria-label')
  if(document.fullscreenElement?.id==='expanded')document.fullscreenElement.replaceChildren(...expanded.childNodes)
  else box.replaceChildren(expanded)
  if(!box.open)box.showModal()
  else{
   // Replacing a focused toolbar button otherwise sends the next key to body.
   const same=[previous,next,minus,zoom,plus,full,exit].find(b=>!b.disabled&&!b.hidden&&b.ariaLabel===focused)
   title.tabIndex=-1
   ;(same||title).focus({preventScroll:true})
  }
  let scale=0,img,drag
  function setScale(n){
   if(!img)return
   scale=n
   frame.classList.toggle('magnified',!!scale)
   img.style.width=scale?img.width*n+'px':''
   zoom.textContent=scale?'Fit':'100%'
   zoom.title=scale?'Fit in window':'View at actual size'
   plus.disabled=scale>=4;minus.disabled=!scale
   frame.scrollLeft=(frame.scrollWidth-frame.clientWidth)/2
   frame.scrollTop=(frame.scrollHeight-frame.clientHeight)/2
  }
  frame.ondblclick=()=>setScale(scale?0:1)
  frame.onpointerdown=e=>{
   if(!scale)return
   drag=[e.clientX+frame.scrollLeft,e.clientY+frame.scrollTop]
   frame.setPointerCapture(e.pointerId)
  }
  frame.onpointermove=e=>{if(drag){frame.scrollLeft=drag[0]-e.clientX;frame.scrollTop=drag[1]-e.clientY}}
  frame.onlostpointercapture=()=>{drag=null}
  try{
   const meta=await source.metadata(f),shot=meta.shot
   const jpg=raw?meta.paired:f
   const tags=jpg?exif(await bytes(jpg.slice(0,65536))):{}
   if(request!==token)return
   info.append(el('small',{},'FILTER / SIMULATION'),el('h2',{},meta.label))
   if(meta.paired)tools.prepend(button('View '+(raw?'JPEG':'RAW'),()=>{
    if(!meta.paired.name.toLowerCase().includes(search.value.trim().toLowerCase()))search.value=''
    raw=!raw;display();show(files.indexOf(meta.paired))
   },'FileImage'))
   const baked=!raw&&!meta.paired&&shot?.look
   tools.prepend(button(baked?'Use settings on sample':shot?.look?'Edit simulation':'Open in editor',async()=>{
    // A JPEG-only shot already has its simulation baked in. Applying it
    // again gives a misleading preview, so open that recipe on the sample.
    await openInEditor(baked?null:raw?f:meta.paired||f,shot)
    box.close()
   },'Pencil','primary'))
   if(baked)tools.prepend(button('Open JPEG as reference',async()=>{
    await openInEditor(f,null);box.close()
   },'FileImage'))
   img=await render(f,meta)
   if(request!==token)return
   frame.replaceChildren(img)
   zoom.disabled=plus.disabled=false
   info.append(table({File:format(f.size),Dimensions:raw?'1280 × 720':img.width+' × '+img.height,
    ...(raw?{Preview:img.width+' × '+img.height}:{}),...tags,
    'JPEG source':shot?.width?shot.width+' × '+shot.width*3/4:null,'Recipe source':meta.source||null,'Flash mode':['Auto','On','Off'][shot?.flash],
    'Shutter to JPEG':shot?.jpegMs?(shot.jpegMs/1000).toFixed(2)+' s':null,
    'Sensor family':sensor(shot?.target),'Battery':shot?.bars!=null?shot.bars+' / 3 bars':null,
    Paired:meta.paired?.name}))
   if(raw)info.append(el('p',{},shot?.look?'Developed with the recorded simulation.':'Neutral 4:3 development. The JPEG shows any original filter or frame.'))
   if(shot?.look){
    const neutral=defaultLook()
    const active=Object.entries(shot.look).filter(([k,v])=>v!==neutral[k])
    const values=Object.fromEntries(active.map(([k,v])=>[adjustmentName(k),adjustmentValue(k,v)]))
    info.append(el('details',{},el('summary',{},'Recorded adjustments · '+active.length),table(values)))
   }
  }catch(e){if(token===request)frame.textContent='Preview unavailable. '+e.message}
  if(token===request)info.append(tools)
 }
 box.onkeydown=e=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();adjacent(e.key==='ArrowRight'?1:-1)}
 }
 box.onclose=()=>{request++;box.replaceChildren()}
 action('jpeg-tab',()=>{raw=false;display()})
 action('raw-tab',()=>{raw=true;display()})
 search.oninput=display
 action('gallery-open',()=>connect('gallery'))
 action('gallery-connect',()=>connect('gallery'))
 display()
 return redraw
}
