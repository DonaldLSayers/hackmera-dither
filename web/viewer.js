import {defaultLook,namesafe} from './model.js'
import {makeEngine,decodeRaw,shotInfo} from './engine.js'
import {$,el,safe,action,button,dialog,close,pick,download,blob,bytes,picture,hex,icon,toast} from './ui.js'

export function viewer(current,importFilm,useRecipe,latestRaw,settings){
 const output=$('output'),ctx=output.getContext('2d')
 const detail=$('raw-detail')
 let source=null
 let engine,loaded=false,compare=false,hold=false,frame=0,stamp=0
 const swatches=Array.from({length:6},()=>{
  const chip=el('button',{onclick:safe(async()=>{await navigator.clipboard.writeText(chip.title);toast('Copied '+chip.title)})})
  $('colours').append(chip)
  return chip
 })
 function stats(p){
  const hist=$('hist'),g=hist.getContext('2d')
  const bins=new Uint32Array(128),col=new Map()
  for(let i=0;i<p.length;i+=28){
   const r=p[i],b=p[i+2],v=p[i+1]
   bins[(r*77+v*150+b*29)>>9]++
   const id=(r>>5)<<6|(v>>5)<<3|(b>>5)
   let a=col.get(id)
   if(!a){a=[0,0,0,0];col.set(id,a)}
   a[0]+=r;a[1]+=v;a[2]+=b;a[3]++
  }
  g.clearRect(0,0,hist.width,hist.height)
  g.fillStyle='#85877f'
  const peak=Math.max(...bins)||1
  for(let i=0;i<128;i++){const h=Math.round(Math.sqrt(bins[i]/peak)*98);g.fillRect(i*2.9375,100-h,3,h)}
  const candidates=[...col.values()].sort((a,b)=>b[3]-a[3]).map(([r,v,b,n])=>[r,v,b].map(x=>Math.round(x/n)))
  const chosen=[]
  for(const distance of [58,27,0])for(const a of candidates){
   if(chosen.length===6)break
   if(!chosen.some(t=>t.reduce((s,x,i)=>s+(x-a[i])**2,0)<distance**2))chosen.push(a)
  }
  chosen.sort((a,b)=>a[0]+a[1]*2+a[2]-b[0]-b[1]*2-b[2])
  swatches.forEach((chip,i)=>{
   chip.hidden=!chosen[i]
   if(!chosen[i])return
   chip.style.background=chip.title=hex(...chosen[i]);chip.setAttribute('aria-label','Copy '+chip.title)
  })
 }
 function paint(){
  frame=0
  if(!loaded)return
  const plain=hold||compare,rgba=engine.render(plain?defaultLook():current().look)
  ctx.putImageData(new ImageData(rgba,output.width,output.height),0,0)
  $('original').hidden=!plain;$('before').setAttribute('aria-pressed',String(plain))
  stats(rgba)
 }
 function render(){if(loaded&&!frame)frame=requestAnimationFrame(paint)}
 // A latched comparison would hide edits, even when switching simulations.
 function edit(){compare=false;render()}
 function label(name,type,credit=false){
  $('photo-name').textContent=name;$('photo-type').textContent=type;$('credit').hidden=!credit
  $('preview-picker').hidden=true
  for(const id of ['output','preview-tools','preview-caption','preview-stats'])$(id).hidden=false
  loaded=true;render()
 }
 function dimensions(width,shot){
  if(output.width!==width){output.width=width;output.height=width*3/4}
  output.style.setProperty('--native-width',width+'px')
  detail.hidden=!source
  if(source){
   detail.value=String(width)
   for(const option of detail.options){
    const n=Number(option.value)
    option.textContent=n+' × '+n*3/4+(n===shot?.width?' · as shot':'')
   }
  }
  $('as-shot').hidden=!shot?.look
  if(shot?.look){
   $('as-name').textContent='Captured with '+shot.name
   action('use-shot',()=>useRecipe(shot))
  }
 }
 detail.onchange=safe(()=>{
  if(!source)return
  const width=Number(detail.value),p=$('photo')
  const x=(p.scrollLeft+p.clientWidth/2)/p.scrollWidth,y=(p.scrollTop+p.clientHeight/2)/p.scrollHeight
  engine.raw(source.data,width)
  dimensions(width,source.shot)
  if(p.classList.contains('zoom'))p.scrollTo(x*p.scrollWidth-p.clientWidth/2,y*p.scrollHeight-p.clientHeight/2)
  render()
 })
 async function loadPhoto(f){
  const id=++stamp
  if(f?.size>30000000)throw Error('Choose a photo under 30 MB.')
  if(!engine){
   const response=await fetch('/kit/film.wasm')
   if(!response.ok)throw Error('Couldn’t load the preview. Check your connection and try again.')
   const next=await makeEngine(await response.arrayBuffer())
   if(stamp!==id)return
   engine=next
  }
  const raw=f&&/\.(dng|r10|bin|rf16|raw)$/i.test(f.name)
  const packed=raw?await bytes(f):null,shot=raw?shotInfo(packed):null
  const width=shot?.width||(raw&&settings.detail?960:800)
  const data=raw?decodeRaw(packed):await picture(f||await (await fetch('/sunset.jpg')).blob(),800,600)
  if(stamp!==id)return
  hold=compare=false
  source=raw?{data,shot}:null
  dimensions(width,shot)
  if(raw)engine.raw(data,width)
  else engine.rgba(data.getContext('2d').getImageData(0,0,800,600).data)
  label(f?.name||'Sunset.jpg',raw?'RAW preview':f?'Reference · 4:3':'Sample · 4:3',!f)
 }
 const formats='.dng,.r10,.rf16,.raw,.bin,.jpg,.jpeg,.png,.webp'
 function sourceOptions(modal=false){
  const show=async file=>{
   await loadPhoto(file)
   if(modal&&choices.isConnected)close()
  }
  const choices=el('div',{className:'source-options'},
   button('Open photo',()=>pick(formats,show),'ImagePlus','primary'),
   button('Latest RAW from card',async()=>show(await latestRaw()),'Usb'),
   button('Choose one RAW file',()=>pick('.dng,.r10,.rf16,.raw,.bin',show),'FileImage'),
   button('Use sample photo',()=>show(),'Image'))
  return choices
 }
 $('preview-picker').append(sourceOptions())
 action('open',()=>pick(formats,loadPhoto))
 action('source',()=>dialog('Preview source',sourceOptions(true),
  el('p',{},'For a new USB shot, set RAW + JPG to USB on the camera. Plug in, take a photo within 90 seconds and wait for the drive to appear.'),
  el('p',{},'If you opened a folder once, choose Card → Reconnect card to see newer photos.')))
 action('save-photo',async()=>{
  if(!loaded)return
  const b=await blob(output,'image/jpeg',.95)
  download(b,namesafe(current().name)+' preview.jpg')
 })
 action('before',()=>{compare=!compare;render()})
 for(const event of ['keydown','keyup'])window.addEventListener(event,e=>{
  if(!loaded||e.code!=='Space'||$('modal').open||$('page-films').hidden||e.target.matches('input,button,summary,select,a'))return
  e.preventDefault();hold=event==='keydown';render()
 })
 window.addEventListener('blur',()=>{hold=false;render()})
 action('zoom',()=>{
  const enable=$('photo').classList.toggle('zoom')
  const z=$('zoom')
  z.replaceChildren(icon(enable?'ZoomOut':'ZoomIn'))
  z.title=enable?'Fit photo':'Zoom to 100%';z.setAttribute('aria-label',z.title)
  const p=$('photo')
  p.scrollTo((p.scrollWidth-p.clientWidth)/2,(p.scrollHeight-p.clientHeight)/2)
 })
 window.addEventListener('dragover',e=>{e.preventDefault();if(!$('page-films').hidden)$('drop').hidden=false})
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
 window.addEventListener('drop',safe(async e=>{
  e.preventDefault();$('drop').hidden=true
  if(!$('modal').open&&!$('page-films').hidden&&e.dataTransfer.files[0]){
   const file=e.dataTransfer.files[0]
   if(/\.json$/i.test(file.name))return importFilm(file)
   if(/\.png$/i.test(file.name)&&file.size<2000000){
    try{await importFilm(file);return}catch(e){if(!/No unique recipe/.test(e.message))throw e}
   }
   await loadPhoto(file)
  }
 }))
 return {render,edit,loadPhoto}
}
