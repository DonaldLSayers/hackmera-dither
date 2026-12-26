import {createElement, Heart, Upload, Plus, ChevronDown, FolderSync, ImagePlus, Camera, SquareSplitHorizontal, ZoomIn, ZoomOut, Download, Pencil, Ellipsis, Undo2, Redo2, RotateCcw, FileImage, Usb, FolderOpen, X, Eye, EyeOff, Eraser, Copy, Trash2, Play, FileJson, Video, Scan, Check, Image, Package, HardDrive, CalendarDays, LayoutGrid, Clock3, File as FileIcon} from 'lucide'
const icons={Heart,Upload,Plus,ChevronDown,FolderSync,ImagePlus,Camera,SquareSplitHorizontal,ZoomIn,ZoomOut,Download,Pencil,Ellipsis,Undo2,Redo2,RotateCcw,FileImage,Usb,FolderOpen,X,Eye,EyeOff,Eraser,Copy,Trash2,Play,FileJson,Video,Scan,Check,Image,Package,HardDrive,CalendarDays,LayoutGrid,Clock3,File:FileIcon}
export const $=id=>document.getElementById(id)
export function el(tag,props={},...children){
 const node=Object.assign(document.createElement(tag),props)
 node.append(...children)
 return node
}
export function icon(name){
 const svg=createElement(icons[name])
 svg.setAttribute('aria-hidden','true')
 return svg
}
for(const i of document.querySelectorAll('i[data-i]'))i.replaceWith(icon(i.dataset.i))
let timer
export function toast(message){
 clearTimeout(timer)
 const t=$('toast'),parent=$('modal').open?$('modal'):document.body
 parent.append(t)
 t.textContent=message;t.hidden=false
 timer=setTimeout(()=>{t.hidden=true},5500)
}
export const safe=fn=>async(...args)=>{
 try{await fn(...args)}catch(e){if(e.name!=='AbortError')toast(e.message||'Something went wrong.')}
}
export const action=(id,fn)=>$(id).onclick=safe(fn)
export function button(text,fn,symbol,cls='secondary'){
 const b=el('button',{className:cls,onclick:safe(fn)},text)
 if(symbol)b.prepend(icon(symbol))
 return b
}
export function tool(text,symbol,fn){
 const b=button('',fn,symbol,'icon')
 b.title=text;b.setAttribute('aria-label',text)
 return b
}
export function dialog(title,...items){
 const modal=$('modal')
 $('modal-title').textContent=title
 $('dialog-content').replaceChildren(...items)
 $('toast').hidden=true
 if(!modal.open)modal.showModal()
 else $('dismiss').focus({preventScroll:true})
 modal.scrollTop=0
}
export function close(){$('modal').close()}
action('dismiss',close)
$('modal').addEventListener('click',e=>{
 if(e.target!==$('modal'))return
 const b=e.target.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
})
export function pick(accept,callback,multiple=false){
 const input=el('input',{type:'file',multiple,accept})
 input.onchange=safe(async()=>{if(input.files.length)await callback(multiple?[...input.files]:input.files[0])})
 input.click()
}
export async function folder(mode='read'){
 return window.showDirectoryPicker({mode,id:'charmera'})
}
export function download(data,name,type){
 const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}))
 el('a',{href:url,download:name}).click()
 setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export const blob=(canvas,type='image/png',quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not encode picture.')),type,quality))
export const bytes=async b=>new Uint8Array(await b.arrayBuffer())
export const canvas=(width,height)=>el('canvas',{width,height})
export function drawCover(c,src){
 const w=src.videoWidth||src.width,h=src.videoHeight||src.height
 const scale=Math.max(c.width/w,c.height/h)
 const ctx=c.getContext('2d',{willReadFrequently:true})
 ctx.clearRect(0,0,c.width,c.height)
 ctx.drawImage(src,(c.width-w*scale)/2,(c.height-h*scale)/2,w*scale,h*scale)
 return ctx
}
export async function picture(file,w,h){
 if(file.size>30000000)throw Error('Choose a picture smaller than 30 MB.')
 const img=await createImageBitmap(file)
 const c=canvas(w,h)
 drawCover(c,img);img.close()
 return c
}
export const hex=(r,g,b)=>'#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1)
export function drawIcon(c,pixels){
 const ctx=c.getContext('2d'),s=c.width/16
 ctx.clearRect(0,0,c.width,c.height)
 pixels.forEach((v,i)=>{if(v){ctx.fillStyle=v;ctx.fillRect((i%16)*s,(i>>4)*s,s,s)}})
 return c
}
