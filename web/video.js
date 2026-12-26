import {readAVI,isAVI,frameBitmap,soundBuffer} from './avi.js'
import {button,canvas,el,drawCover,icon} from './ui.js'

const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const nativePlayer=file=>el('video',{controls:true,playsInline:true,preload:'metadata',src:URL.createObjectURL(file)})
function dispose(video){
 const url=video.src
 video.pause()
 video.removeAttribute('src')
 video.load()
 URL.revokeObjectURL(url)
}
export async function videoThumbnail(file){
 const image=canvas(300,225)
 let duration
 if(isAVI(file)){
  const {frames,duration:seconds}=await readAVI(file)
  duration=seconds
  const bitmap=await frameBitmap(file,frames[0])
  try{drawCover(image,bitmap)}finally{bitmap.close()}
 }else{
  const video=nativePlayer(file)
  try{
   video.preload='auto'
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Video is taking too long to open.')),8000)
    video.onloadeddata=()=>{clearTimeout(timer);resolve()}
    video.onerror=()=>{clearTimeout(timer);reject(Error('Unsupported format.'))}
   })
   duration=video.duration
   video.width=video.videoWidth;video.height=video.videoHeight
   drawCover(image,video)
  }finally{dispose(video)}
 }
 return {image,label:Number.isFinite(duration)?clock(duration)+' · Video':'Video'}
}

export function videoPlayer(file,frame,details){
 let closed=false
 frame.classList.add('video-frame')
 if(!isAVI(file)){
  const video=nativePlayer(file)
  video.onloadedmetadata=()=>details({Duration:clock(video.duration),Dimensions:video.videoWidth+' × '+video.videoHeight})
  video.onerror=()=>{if(!closed)frame.textContent='Chrome can’t play this format. Download the original to try another player.'}
  frame.replaceChildren(video)
  return ()=>{closed=true;dispose(video)}
 }
 let animation,playing=false,muted=false,seconds=0,origin=0,rendering=false,painted=-1
 let context,gain,reading=false,nextSound=0,session=0
 const sounds=new Set()
 const stopSounds=()=>{
  session++
  reading=false
  for(const node of sounds)node.stop()
  sounds.clear()
 }
 const toggle=button('',()=>playing?pause():start(),null,'movie-toggle')
 const mute=button('',()=>{
  muted=!muted
  if(gain)gain.gain.value=muted?0:1
  update()
 },null,'movie-mute')
 const seek=el('input',{type:'range',min:0,value:0,step:'0.01',ariaLabel:'Video position'})
 const time=el('span',{className:'movie-time'})
 const controls=el('div',{className:'movie-controls'},toggle,seek,time,mute)
 const surface=el('div',{className:'movie-screen'})
 const centre=button('',()=>start(),'Play','movie-start')
 centre.ariaLabel='Play video'
 let movie,picture
 const now=()=>context?context.currentTime:performance.now()/1000
 function update(){
  toggle.ariaLabel=toggle.title=playing?'Pause':'Play'
  toggle.replaceChildren(icon(playing?'Pause':'Play'))
  centre.hidden=playing
  mute.ariaLabel=mute.title=muted?'Unmute':'Mute'
  mute.replaceChildren(icon(muted?'VolumeX':'Volume2'))
 }
 function pause(){
  playing=false
  cancelAnimationFrame(animation)
  stopSounds()
  update()
 }
 function fail(error){
  if(closed)return
  pause()
  frame.replaceChildren(el('p',{role:'alert'},'Video unavailable. '+error.message))
 }
 async function start(){
  if(playing||closed||!picture)return
  if(seconds>=movie.duration)seconds=0
  playing=true
  update()
  const token=++session
  if(movie.audio.length){
   try{
    if(!context){
     context=new AudioContext()
     gain=context.createGain()
     gain.gain.value=muted?0:1
     gain.connect(context.destination)
    }
    await context.resume()
   }catch{
    mute.hidden=true
    context?.close().catch(()=>{})
    context=null
   }
  }
  if(closed||session!==token)return
  origin=now()-seconds
  nextSound=0
  while(nextSound+1<movie.audio.length&&movie.audio[nextSound+1].time<=seconds)nextSound++
  tick()
 }
 async function queueAudio(token){
  if(!context||reading||nextSound>=movie.audio.length)return
  reading=true
  try{
   while(token===session&&nextSound<movie.audio.length&&movie.audio[nextSound].time<seconds+0.6){
    const packet=movie.audio[nextSound++]
    const buffer=await soundBuffer(file,packet,movie.pcm,context)
    if(token!==session||closed)return
    const delay=origin+packet.time-now()
    if(delay<=-buffer.duration)continue
    const node=context.createBufferSource()
    node.buffer=buffer
    node.connect(gain)
    sounds.add(node)
    node.onended=()=>sounds.delete(node)
    node.start(Math.max(context.currentTime,origin+packet.time),Math.max(0,-delay))
   }
  }catch(e){if(token===session)fail(e)}
  finally{if(token===session)reading=false}
 }
 function tick(){
  if(!playing||closed)return
  seconds=Math.min(movie.duration,Math.max(0,now()-origin))
  paint()
  if(seconds>=movie.duration){pause();return}
  queueAudio(session)
  animation=requestAnimationFrame(tick)
 }
 function current(){
  return movie.frames[Math.min(movie.frames.length-1,Math.floor(seconds*movie.fps))]
 }
 async function paint(){
  const stamp=clock(seconds)+' / '+clock(movie.duration)
  if(time.textContent!==stamp){time.textContent=stamp;seek.ariaValueText=stamp}
  seek.value=seconds
  seek.style.setProperty('--to',100*seconds/movie.duration+'%')
  const target=current()
  if(rendering||painted===target.start)return
  rendering=true
  try{
   const bitmap=await frameBitmap(file,target)
   if(!closed){
    picture.getContext('2d').drawImage(bitmap,0,0,picture.width,picture.height)
    painted=target.start
   }
   bitmap.close()
  }catch(e){fail(e);return}
  finally{rendering=false}
  if(!closed&&painted!==current().start)paint()
 }
 seek.oninput=()=>{
  seconds=Math.min(movie.duration,Number(seek.value))
  if(playing){pause();start()}
  paint()
 }
 readAVI(file).then(data=>{
  if(closed)return
  movie=data
  const {width,height,duration,fps,audio,pcm,hasAudio}=movie
  picture=canvas(width,height)
  picture.onclick=toggle.onclick
  seek.max=duration
  mute.hidden=!audio.length
  surface.append(picture,centre)
  frame.replaceChildren(surface,controls)
  details({Duration:duration.toFixed(2)+' s',Dimensions:width+' × '+height,'Frame rate':Number(fps.toFixed(2))+' fps',
   Video:'Motion JPEG',Audio:audio.length?(pcm.channels===1?'Mono':'Stereo')+' · '+pcm.rate/1000+' kHz':hasAudio?'Unsupported audio':'Silent'})
  update()
  paint()
 }).catch(fail)
 return ()=>{
  closed=true
  pause()
  context?.close().catch(()=>{})
 }
}
