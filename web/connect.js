import {inspectCard} from './card.js'
import {hash} from './kit.js'
import {el,dialog} from './ui.js'

export const linux=/Linux/i.test(navigator.platform)&&!/Android/i.test(navigator.userAgent)

export function connectionHelp(){
 const a=el('a',{href:'/hackmera-connect.py',download:'hackmera-connect.py',className:'connector-download'},'Download Hackmera Connect for Linux')
 dialog('Direct USB sync on Linux',
  el('p',{},'Use Hackmera 0.2.3 or later for direct sync. This optional Python 3 program lets Zen and Firefox write to your camera. It runs locally while you use the app.'),
  a,
  el('ol',{className:'connector-steps'},
   el('li',{},'Open a terminal in your Downloads folder. Run this command.',el('code',{},'python3 -I hackmera-connect.py')),
   el('li',{},'Turn on the camera with the card inside. Wait for the menu, connect USB-C and open the drive in Files if needed.'),
   el('li',{},'Use the tab that opens. Allow local access if prompted. You can paste the private link from the terminal into Zen instead.'),
   el('li',{},'Review your changes in Sync to card, then choose Write and verify. Eject before unplugging.')),
  el('p',{},'Only the Hackmera site can use this session. Keep the link private. Press Ctrl+C in the terminal to stop. You can always use the manual ZIP option.'))
}

// The launcher puts an unguessable key in the URL fragment. It is never sent
// to the website, persisted to disk by the app or included in camera requests.
function takeLink(){
 const m=/^#connect=(\d{4,5})\.([\w-]{43})$/.exec(location.hash)
 if(!m)return
 history.replaceState(null,'',location.pathname+location.search)
 if(+m[1]>=1024&&+m[1]<=65535)return {origin:'http://127.0.0.1:'+m[1],key:m[2]}
}
const link=takeLink()
function base64(b){
 let text=''
 for(let i=0;i<b.length;i+=8192)text+=String.fromCharCode(...b.subarray(i,i+8192))
 return btoa(text)
}
function remoteFile(path,size,lastModified,request){
 // Read only the header for metadata. Full-size photos are fetched on demand.
 const name=path.split('/').pop()
 async function get(end=size){
  if(end>30000000)throw Error('Camera file too large.')
  if(!end)return new ArrayBuffer(0)
  const data=await (await request('/read/'+path+'?'+end)).arrayBuffer()
  if(data.byteLength!==end)throw Error('The photo changed. Refresh the card.')
  return data
 }
 return {name,size,lastModified,arrayBuffer:()=>get(),
  slice:(start,end=size)=>({arrayBuffer:async()=>(await get(Math.min(size,end))).slice(start,end)}),
  materialize:async()=>new File([await get()],name,{lastModified,type:/\.jpe?g$/i.test(name)?'image/jpeg':'application/octet-stream'})}
}

function usbDrive(id,send){
 const request=(path,body)=>send(path,id,body)
 let revision
 const dir={remote:true,id,
  async scan(){
   const data=await (await request('/files')).json()
   const files=data.files.map(([path,size,time])=>[path,remoteFile(path,size,time,request)])
   const card=await inspectCard(files,null,true)
   card.usb=dir
   card.volume=data.volume
   if(data.bars!=null)card.battery={bars:data.bars,atConnection:true}
   if(data.target&&data.target!==card.target){
    card.warning='The camera and the card report different firmware. Sync is disabled.'
    card.installed=false
   }
   card.usbTarget=data.target
   if(data.writable&&data.target&&card.installed&&!card.pending){
    card.dir=dir
    revision=data.revision
   }else{
    revision=null
    if(card.installed&&!data.target&&!card.pending)card.warning='USB did not confirm the running build. Turn on Hackmera before plugging in. For versions before 0.2.3, update the card files manually first.'
   }
   return card
  },
  async requestPermission(){return revision?'granted':'denied'},
  async write(files,target){
   if(!revision)throw Error('Reconnect the camera to allow direct sync.')
   const body={target,revision,files:Object.fromEntries(Object.entries(files).map(([name,b])=>[name,base64(b)]))}
   const verified=await (await request('/sync',body)).json()
   for(const [name,b] of Object.entries(files))if(verified[name]!==await hash(b))throw Error('The camera copy could not be verified. Check the drive before restarting.')
  }}
 return dir
}

export function companion(current,connected,lost,render,canOpen){
 let running=!!link,busy=false,misses=0,status='Looking for your Charmera…',timer
 async function send(path,id,packet){
  if(!running)throw Error('Hackmera Connect is closed.')
  const headers={'X-Hackmera':link.key}
  if(id)headers['X-Card']=id
  if(packet)headers['Content-Type']='application/json'
  const response=await fetch(link.origin+path,{headers,method:packet?'POST':'GET',body:packet?JSON.stringify(packet):undefined,
   referrerPolicy:'no-referrer',cache:'no-store',credentials:'omit',mode:'cors',redirect:'error',signal:AbortSignal.timeout(packet?60000:15000)})
  if(!response.ok)throw Error((await response.json()).error||'Camera request failed.')
  return response
 }
 async function check(){
  if(!running||busy||document.hidden||(current()?!current().usb:!canOpen()))return
  busy=true
  try{
   const {id}=await (await send('/status')).json()
   if(!running||current()&&!current().usb)return
   if(current()&&id!==current().usb.id)lost()
   if(!id)status='Hackmera Connect is ready. Plug in your camera and open the drive in Files.'
   else if(canOpen()){
    const next=await usbDrive(id,send).scan()
    if(running&&!current())connected(next)
   }
   misses=0
  }catch(e){
   if(++misses>=2&&current()?.usb)lost()
   status=e instanceof TypeError||e.name==='TimeoutError'?'Cannot reach Hackmera Connect. Reopen it and allow local access in this browser.':e.message
  }finally{busy=false;render()}
 }
 function stop(){
  running=false
  if(link)link.key=''
  clearInterval(timer)
  document.removeEventListener('visibilitychange',check)
 }
 if(running){
  timer=setInterval(check,2500)
  document.addEventListener('visibilitychange',check)
  queueMicrotask(check)
 }
 async function open(){
  const {id}=await (await send('/status')).json()
  if(!id)throw Error('Connect the camera and open its drive in Files.')
  return usbDrive(id,send).scan()
 }
 return {get running(){return running},get status(){return status},stop,open}
}
