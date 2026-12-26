import {classify,identifyJPEG} from './kit.js'
import {references,fetchReference} from './reference.js'
import {$,el,button,dialog,close,bytes,toast} from './ui.js'

export function note(id,message,kind=''){
 const output=$(id)
 output.textContent=message
 output.hidden=!message
 output.className=kind
}
export function progress(id,n){
 for(const [i,item] of Array.from($(id).children).entries()){
  item.classList.toggle('complete',i+1<n)
  if(n===i+1)item.setAttribute('aria-current','step')
  else item.removeAttribute('aria-current')
 }
}
export function focusTitle(title){
 title.tabIndex=-1
 title.focus({preventScroll:true})
 window.scrollTo(0,0)
}
export async function copyFilename(id){
 const name=$(id).textContent
 if(!name)return
 try{
  await navigator.clipboard.writeText(name)
  toast('Copied filename')
 }catch{
  window.getSelection().selectAllChildren($(id))
  toast('The name is selected. Use Copy, then paste it when renaming the file.')
 }
}
export const checkPhoto=async f=>identifyJPEG(await bytes(f.slice(0,1424)))
export function chooseSensor(onSelect){
 const choose=type=>{close();onSelect(type)}
 dialog('Only select a known sensor',el('p',{},'Use an independent sensor identification or a verified copy of your own camera’s firmware. A failed photo check is inconclusive. Guessing can make the camera unusable.'),
  button('SP140A · early',()=>choose('early')),button('OV9732 · later',()=>choose('late')),button('Cancel',close))
}
export async function readFirmware(family,file,controller){
 const ref=references[family]
 const timer=setTimeout(()=>controller.abort(),30000)
 try{
  if(file&&file.size>2097152)throw Error('This file is too large to be a Charmera firmware image.')
  const data=file?await bytes(file):await fetchReference(ref,controller.signal)
  const result=await classify(data)
  if(result==='v006')throw Error('This is v006. Hackmera uses the v008 reference for SP140A. Choose the v008 file.')
  if(result!==ref.target)throw Error('This is '+result+'. Your selected sensor requires '+ref.target+'. Mismatched file blocked.')
  return data
 }catch(e){
  if(!file&&(e.name==='AbortError'||e.name==='TypeError'))throw Error('Couldn’t reach GitHub. Try again or use View source to download the .bin, then open it here.')
  throw e
 }finally{clearTimeout(timer)}
}
