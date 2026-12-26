// MJPEG AVI from the Charmera. Keep only the index in memory. The camera
// repeats index entries to hold a frame, so scanning JPEGs loses timing.
export const isAVI=file=>/\.avi$/i.test(file.name)
const invalid=()=>{throw Error('The AVI index is missing or incomplete. Download the original to try another player.')}
const view=async(file,start,n)=>new DataView(await file.slice(start,start+n).arrayBuffer())
const tag=(v,p)=>String.fromCharCode(v.getUint8(p),v.getUint8(p+1),v.getUint8(p+2),v.getUint8(p+3))
const u32=(v,p)=>v.getUint32(p,true)
const u16=(v,p)=>v.getUint16(p,true)
const next=n=>n+n%2

export async function readAVI(file){
 const h=await view(file,0,256*1024)
 if(h.byteLength<32||tag(h,0)!=='RIFF'||tag(h,8)!=='AVI ')invalid()
 let width,height,fps,codec,videoID,audioID,pcm,movi,end,streams=0
 function headers(start,limit,depth=0){
  if(depth>3)invalid()
  let type=''
  for(let i=start;i+8<=Math.min(h.byteLength,limit);){
   const key=tag(h,i),length=u32(h,i+4),p=i+8
   if(p+length>limit)invalid()
   i=p+next(length)
   if(key==='LIST'&&length>=4&&p+4<=h.byteLength){
    const kind=tag(h,p)
    if(kind==='movi'){movi=p;end=i;return}
    if(kind==='hdrl'||kind==='strl')headers(p+4,p+length,depth+1)
   }else if(p+length<=h.byteLength){
    if(key==='strh'&&length>=32){
     const id=String(streams++).padStart(2,'0')
     type=tag(h,p)
     if(type==='vids'){
      videoID=id
      fps=u32(h,p+24)/u32(h,p+20)
      codec=tag(h,p+4)
     }else if(type==='auds')audioID=id
    }else if(key==='strf'&&type==='vids'&&length>=20){
     width=u32(h,p+4);height=u32(h,p+8);codec=tag(h,p+16)
    }else if(key==='strf'&&type==='auds'&&length>=16){
     const channels=u16(h,p+2),rate=u32(h,p+4),bits=u16(h,p+14)
     if(u16(h,p)===1&&[1,2].includes(channels)&&[8,16].includes(bits)&&rate>=8000&&rate<=96000)
      pcm={channels,rate,bits,block:channels*bits/8}
    }
   }
  }
 }
 headers(12,file.size)
 if(!movi||!videoID||!width||!height||width>4096||height>4096||!(fps>=1&&fps<=120))invalid()
 if(codec.toUpperCase()!=='MJPG')throw Error('This AVI uses a different video format. Download the original to play it.')
 let pos=end
 for(let i=0;i<16;i++){
  const chunk=await view(file,pos,8)
  if(chunk.byteLength<8)invalid()
  const size=u32(chunk,4)
  if(tag(chunk,0)!=='idx1'){pos+=8+next(size);continue}
  if(size%16||size>16*1024*1024||size+pos+8>file.size)invalid()
  const idx=await view(file,pos+8,size)
  const frames=[],audio=[]
  let origin,samples=0
  for(let at=0;at<size;at+=16){
   const key=tag(idx,at),offset=u32(idx,at+8),length=u32(idx,at+12)
   const video=key===videoID+'dc'||key===videoID+'db'
   if(!video&&key!==audioID+'wb')continue
   if(!length){
    if(video&&frames.length)frames.push(frames.at(-1))
    continue
   }
   origin??=offset>=movi+4?0:movi
   const start=origin+offset+8
   if(start<movi+12||start+length>end||length>16*1024*1024)invalid()
   if(video)frames.push({start,length})
   else if(pcm&&length%pcm.block===0){
    audio.push({start,length,time:samples/pcm.rate})
    samples+=length/pcm.block
   }
  }
  if(!frames.length)invalid()
  return {frames,width,height,fps,audio,pcm,hasAudio:!!audioID,duration:frames.length/fps}
 }
 invalid()
}

export async function frameBitmap(file,frame){
 return createImageBitmap(file.slice(frame.start,frame.start+frame.length,'image/jpeg'))
}

// Decode one audio packet at a time, never an entire recording.
export async function soundBuffer(file,chunk,pcm,context){
 const {channels,rate,bits,block}=pcm
 const bytes=await view(file,chunk.start,chunk.length)
 const sound=context.createBuffer(channels,chunk.length/block,rate)
 for(let channel=0;channel<channels;channel++){
  const out=sound.getChannelData(channel)
  for(let i=0,p=channel*bits/8;i<out.length;i++,p+=block)
   out[i]=bits===16?bytes.getInt16(p,true)/32768:(bytes.getUint8(p)-128)/128
 }
 return sound
}
