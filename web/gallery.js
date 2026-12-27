import {makeEngine,decodeRaw} from './engine.js'
import {defaultLook,adjustmentName,adjustmentValue} from './model.js'
import {timelineFor,ordered,dayLabel} from './timeline.js'
import {videoThumbnail,videoPlayer} from './video.js'
import {sensor} from './card.js'
import {$,el,safe,action,button,download,bytes,canvas,photoView,drawCover,dialog,close} from './ui.js'

const format=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(2)+' MB'
const isRaw=f=>!/\.jpe?g$/i.test(f.name)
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
 const day=$('timeline-day'),order=$('timeline-order'),status=$('timeline-status')
 let timeline=false,clock,indexes=new Map(),reveal
 let card,files=[],kind='jpeg',stopVideo,page=0,request=0,index=0,queue=[],workers=0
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
    if(kind==='video'){
     const {image,label}=await videoThumbnail(file)
     if(page===stamp){slot.replaceChildren(image);node.lastChild.textContent=label}
     continue
    }
    const meta=await card.metadata(file)
    if(page!==stamp)continue
    node.lastChild.textContent=meta.label==='Not recorded'?'No filter record':meta.label
    const image=await render(kind==='raw'&&meta.paired?meta.paired:file,meta,true)
    if(page===stamp)slot.replaceChildren(image)
   }catch{slot.textContent='Preview unavailable';if(node.lastChild.textContent==='…')node.lastChild.textContent='Metadata unavailable'}
  }
  workers--
 }
 async function display(){
  const stamp=++page
  queue=[];observer.disconnect();grid.replaceChildren()
  files=[];reveal=null
  const raw=kind==='raw',video=kind==='video'
  const noun=n=>video?n===1?' video':' videos':n===1?' photo':' photos'
  for(const id of ['raw','jpeg','video'])$(id+'-tab').setAttribute('aria-pressed',String(kind===id))
  $('timeline-help').lastChild.textContent=video?'File time':'Camera time'
  $('timeline-view').setAttribute('aria-pressed',String(timeline))
  $('grid-view').setAttribute('aria-pressed',String(!timeline))
  const photos=card?.photos||[],negatives=card?.raw||[],movies=card?.videos||[]
  $('video-tab').textContent='Videos · '+movies.length
  $('jpeg-tab').textContent='JPEG · '+photos.length
  $('raw-tab').textContent='RAW · '+negatives.length
  $('gallery-start').hidden=!!card
  $('file-types').hidden=$('gallery-connect').hidden=!card
  $('gallery-connect').querySelector('span').textContent=card?.dir?'Refresh card':'Reconnect card'
  search.hidden=$('gallery-views').hidden=!card||!photos.length&&!negatives.length&&!movies.length
  const all=video?movies:raw?negatives:photos
  $('timeline-tools').hidden=!timeline||!all.length
  grid.setAttribute('aria-busy','false')
  empty.hidden=true
  let entries=null
  if(timeline&&all.length){
   // Index only the selected tab. Navigation cancels stale scans before
   // they can replace the next view or keep reading a disconnected card.
   if(!indexes.has(all)){
    const progress=n=>{status.textContent='Reading dates · '+n+' / '+all.length}
    progress(0)
    grid.setAttribute('aria-busy','true')
    day.disabled=order.disabled=true
    const list=await clock.index(all,()=>stamp===page,progress)
    if(!list||stamp!==page)return
    indexes.set(all,list)
   }
   entries=ordered(indexes.get(all),order.value==='oldest')
   const dates=new Map()
   for(const e of entries)dates.set(e.day,(dates.get(e.day)||0)+1)
   const selected=day.value
   day.replaceChildren(el('option',{value:''},'All dates'),...[...dates].map(([key,count])=>
    el('option',{value:key},dayLabel(key)+' · '+count)))
   day.value=dates.has(selected)?selected:''
   day.disabled=order.disabled=false
   grid.setAttribute('aria-busy','false')
  }
  const query=search.value.trim().toLowerCase()
  const matches=f=>f.name.toLowerCase().includes(query)
  if(entries){
   entries=entries.filter(e=>(!day.value||day.value===e.day)&&matches(e.file))
   files=entries.map(e=>e.file)
   status.textContent=files.length+noun(files.length)
  }else files=query?all.filter(matches):all
  empty.hidden=!card||!!files.length
  if(!empty.hidden){
   const message=video?'No videos in this folder. Record a clip in Video mode and refresh the card.':!raw?'No JPEGs in this folder.':card.target==='v012'?'This camera supports JPEG only.':card.installed?'Turn on RAW + JPEG in Settings and sync to save a DNG with future photos.':'RAW capture needs Hackmera on a supported camera.'
   const filtered=!!query&&!!all.length
   empty.replaceChildren(el('h2',{},filtered?'No matches':video?'No videos':raw?'No RAW photos':'No JPEG photos'),
    el('p',{},filtered?'Try a different filename or number.':message))
   if(filtered)empty.append(button('Clear search',()=>{search.value='';display();search.focus()}))
   else if(raw&&card.installed&&card.target==='v008')empty.append(button('Settings',()=>{location.hash='camera'}))
   if(!filtered){
    for(const [id,list,label] of [['jpeg',photos,'View JPEGs'],['raw',negatives,'View RAW photos'],['video',movies,'View videos']])
     if(kind!==id&&list.length)empty.append(button(label,()=>switchType(id)))
   }
   return
  }
  const counts=new Map()
  if(entries)for(const e of entries)counts.set(e.day,(counts.get(e.day)||0)+1)
  let shown=0,more
  const tiles=[]
  function batch(until=shown+80){
   more?.remove()
   const fragment=document.createDocumentFragment()
   while(shown<Math.min(files.length,until)){
    const i=shown++,f=files[i],e=entries?.[i]
    if(e&&e.day!==entries[i-1]?.day){
     const n=counts.get(e.day)
     const heading=el('h2',{className:'day-heading'},dayLabel(e.day),el('small',{},n+noun(n)))
     if(video&&e.time)heading.append(el('span',{},'File modified'))
     if(!e.time)heading.append(el('span',{},'No usable camera timestamp'))
     fragment.append(heading)
    }
    const b=button('',()=>show(i),null,'tile')
    const title=el('span',{className:'tile-title'},el('strong',{},f.name))
    if(e?.time)title.append(el('time',{dateTime:e.time.replace(' ','T'),title:e.time},e.time.slice(11)))
    b.file=f
    b.replaceChildren(el('span',{className:'thumb'}),title,el('span',{className:'sub'},'…'))
    tiles.push(b)
    fragment.append(b);observer.observe(b)
   }
   grid.append(fragment)
   if(shown<files.length){
    more=button('Show more',()=>{
     const first=shown
     batch()
     tiles[first]?.focus({preventScroll:true})
    },null,'secondary more-photos')
    grid.append(more)
   }
  }
  batch()
  reveal=i=>{
   if(i>=shown)batch(i+1)
   tiles[i]?.focus({preventScroll:true})
   tiles[i]?.scrollIntoView({block:'nearest'})
  }
 }
 function switchType(next){
  if(next===kind)return
  kind=next;day.value=''
  return display()
 }
 function redraw(next){
  const refresh=card&&next&&card.target===next.target
  request++
  stopVideo?.();stopVideo=null
  box.close();card=next
  clock=next?timelineFor(next):null
  indexes=new Map()
  if(!refresh){search.value='';day.replaceChildren(el('option',{value:''},'All dates'));timeline=false}
  if(!refresh)kind=!next||next.photos.length?'jpeg':next.raw.length?'raw':'video'
  display()
 }
 function adjacent(d){if(index+d>=0&&index+d<files.length)show(index+d)}
 async function show(i,turns=0){
  stopVideo?.();stopVideo=null
  const video=kind==='video',raw=kind==='raw',noun=video?'video':'photo'
  index=i
  const token=++request,f=files[i],source=card
  box.file=f
  const previous=button('←',()=>adjacent(-1),null,'icon'),next=button('→',()=>adjacent(1),null,'icon')
  previous.ariaLabel='Previous '+noun;next.ariaLabel='Next '+noun
  previous.disabled=i===0;next.disabled=i===files.length-1
  const exit=button('',()=>box.close(),'X','icon')
  exit.ariaLabel='Close '+noun
  box.ariaLabel=video?'Video player':'Photo viewer'
  const frame=el('div',{className:'frame'},'Loading…')
  const info=el('aside',{className:'metadata'})
  const rotate=el('button',{className:'icon',hidden:true})
  const zoom=button('100%',()=>setScale(scale?0:1),'ZoomIn','secondary')
  const full=button('',async()=>document.fullscreenElement?document.exitFullscreen():$('expanded').requestFullscreen(),'Scan','icon')
  full.ariaLabel='Fullscreen';full.hidden=!document.fullscreenEnabled
  const plus=button('+',()=>setScale(Math.min(4,scale?scale*2:2)),null,'icon')
  plus.ariaLabel='Zoom in'
  const minus=button('−',()=>setScale(scale>1?scale/2:0),null,'icon')
  minus.ariaLabel='Zoom out'
  zoom.disabled=minus.disabled=plus.disabled=true
  zoom.hidden=minus.hidden=plus.hidden=video
  for(const b of [previous,next,full,plus,minus,exit])b.title=b.ariaLabel
  zoom.title='View at actual size'
  const title=el('div',{className:'row photo-bar'},previous,el('small',{},(i+1)+' / '+files.length),next,
   el('strong',{},f.name),el('span',{className:'spacer'}),rotate,minus,zoom,plus,full,exit)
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
  if(video){
   const meta=await clock.info(f)
   if(request!==token||!box.open)return
   const data=el('div',{})
   info.append(el('small',{},'VIDEO'),el('h2',{},f.name),data,tools)
   const details=props=>data.replaceChildren(table({File:format(f.size),...props,...meta}))
   details({})
   stopVideo=videoPlayer(f,frame,details)
   return
  }
  let scale=0,view,drag
  function setScale(n){
   if(!view)return
   scale=n
   frame.classList.toggle('magnified',!!scale)
   view.zoom(scale)
   zoom.textContent=scale?'Fit':'100%'
   zoom.title=scale?'Fit in window':'View at actual size'
   plus.disabled=scale>=4;minus.disabled=!scale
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
   const tags=await clock.info(f)
   if(request!==token)return
   info.append(el('small',{},'FILTER / SIMULATION'),el('h2',{},meta.label))
   if(meta.paired)tools.prepend(button('View '+(raw?'JPEG':'RAW'),async e=>{
    e.currentTarget.disabled=true
    e.currentTarget.textContent=timeline?'Reading dates…':'Loading…'
    if(!meta.paired.name.toLowerCase().includes(search.value.trim().toLowerCase()))search.value=''
    kind=raw?'jpeg':'raw'
    await display()
    if(token!==request||!box.open)return
    if(!files.includes(meta.paired)){day.value='';await display()}
    if(token===request&&box.open&&files.includes(meta.paired))show(files.indexOf(meta.paired),view?.turns??turns)
   },'FileImage'))
   const negative=raw?f:meta.paired
   // A JPEG has already been processed. Use its matching RAW or offer
   // to apply just the recorded settings to the demo.
   if(negative||shot?.look)tools.prepend(button(!negative?'Use settings on sample':shot?.look?'Edit simulation':'Open RAW in editor',async()=>{
    await openInEditor(negative||null,shot,negative?(view?.turns??turns):0)
    box.close()
   },'Pencil','primary'))
   const img=await render(f,meta)
   if(request!==token)return
   view=photoView(frame,img,rotate)
   view.zoom(0,turns)
   rotate.hidden=zoom.disabled=plus.disabled=false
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
  if(e.target.matches('input, video'))return
  if(e.code==='Space'&&stopVideo&&!e.target.closest('button')){
   e.preventDefault();box.querySelector('.movie-toggle')?.click();return
  }
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();adjacent(e.key==='ArrowRight'?1:-1)}
 }
 box.onclose=()=>{
  if(box.open)return
  stopVideo?.();stopVideo=null
  request++;box.replaceChildren()
  if(location.hash==='#gallery'&&box.file)reveal?.(files.indexOf(box.file))
  box.file=null
 }
 for(const id of ['jpeg','raw','video'])action(id+'-tab',()=>switchType(id))
 action('timeline-view',()=>{if(!timeline){timeline=true;return display()}})
 action('grid-view',()=>{if(timeline){timeline=false;return display()}})
 day.onchange=order.onchange=display
 action('timeline-help',()=>dialog('How the timeline works',
  el('p',{},'Photos are grouped by the day and time recorded by the camera. Times appear as recorded, with no time zone conversion.'),
  el('p',{},'Hackmera RAW files use the matching JPEG’s time. Photos with missing or invalid dates appear last under Date unknown. Copying a file to your computer won’t change its place.'),
  el('p',{},'The Charmera does not save a reliable recording date inside its videos. The video timeline uses the file’s modification time on this computer. Copying or editing a clip may change that time.'),
  el('p',{},'Dates look wrong? Check Date & Time on your Charmera. A clock reset can affect the dates of later photos.'),
  button('Got it',close,null,'primary')))
 search.oninput=display
 action('gallery-open',()=>connect('gallery'))
 action('gallery-connect',()=>connect('gallery'))
 display()
 return redraw
}
