// Treat the camera clock as a local calendar value. It has no time zone.
// Charmera writes "YYYY:MM:DD:HH:MM:SS", most EXIF encoders use a space.
export function cameraTime(value){
 const parts=/^(\d{4}):(\d\d):(\d\d)[: ](\d\d):(\d\d):(\d\d)$/.exec(value)
 if(!parts)return null
 const [,year,month,day,hour,minute,second]=parts.map(Number)
 if(year<1||month<1||month>12||hour>23||minute>59||second>59)return null
 const leap=year%4===0&&(year%100!==0||year%400===0)
 if(day<1||day>[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1])return null
 return parts[1]+'-'+parts[2]+'-'+parts[3]+' '+parts.slice(4).join(':')
}

// Read only the first TIFF directory and its EXIF subdirectory. File offsets
// in a JPEG must stay inside the APP1 segment, even when other data follows.
export function exif(b){
 const result={},v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 const stamps={}
 function tiff(t,end){
  const bound=Math.min(end,b.length)
  if(t+8>bound||![0x4949,0x4d4d].includes(v.getUint16(t)))return
  const le=v.getUint16(t)===0x4949
  const u16=i=>v.getUint16(i,le),u32=i=>v.getUint32(i,le)
  if(u16(t+2)!==42)return
  function read(i,nested=false){
   if(i<t+8||i+2>bound)return
   const count=Math.min(128,u16(i))
   for(let k=i+2;k+12<=bound&&k<i+2+12*count;k+=12){
    const tag=u16(k),type=u16(k+2),size=u32(k+4),addr=t+u32(k+8)
    if(tag===34665&&!nested&&type===4&&size===1){read(addr,true);continue}
    const field=({271:'Make',272:'Model',34855:'ISO',33434:'Shutter',33437:'Aperture',37386:'Focal length'})[tag]
    const date=tag===306||tag===36867||tag===36868
    if(!date&&!field)continue
    if(type===2&&size>4&&size<=128&&addr>=t+8&&addr+size<=bound){
     const value=new TextDecoder().decode(b.subarray(addr,addr+size)).split('\0')[0].trim()
     if(date)stamps[tag]=cameraTime(value)
     else if(value)result[field]=value
    }else if(type===3&&size===1&&tag===34855&&u16(k+8))result[field]=u16(k+8)
    else if(field&&type===5&&size===1&&addr>=t+8&&addr+8<=bound&&u32(addr+4)){
     const x=u32(addr)/u32(addr+4)
     if(x>0)result[field]=tag===33434?(x<1?'1/'+Math.round(1/x):x)+' s':tag===33437?'ƒ/'+x:x+' mm'
    }
   }
  }
  read(t+u32(t+4))
 }
 if(b.length>=2&&v.getUint16(0)===0xffd8){
  for(let p=2;p+4<=b.length;){
   const code=v.getUint16(p),len=v.getUint16(p+2)
   if(code===0xffda||code===0xffd9||len<2)break
   if(code===0xffe1&&len>=8&&p+10<=b.length&&v.getUint32(p+4)===0x45786966&&v.getUint16(p+8)===0){
    tiff(p+10,p+len+2)
    break
   }
   p+=len+2
  }
 }else tiff(0,b.length)
 // DateTimeOriginal takes precedence over digitisation and modification.
 const time=stamps[36867]||stamps[36868]||stamps[306]
 if(time)result['Camera clock']=time
 return result
}

export function timelineFor(card){
 const tags=new WeakMap(),times=new WeakMap()
 async function read(file){
  // The actual Charmera timestamps end at byte 1330. Allow other cameras
  // a larger header if needed. Never use a computer's file copy time.
  const header=async size=>exif(new Uint8Array(await file.slice(0,size).arrayBuffer()))
  const first=await header(4096)
  return !first['Camera clock']&&file.size>4096&&/\.jpe?g$/i.test(file.name)?header(65536):first
 }
 function metadata(f){
  if(!tags.has(f))tags.set(f,read(f).catch(()=>({})))
  return tags.get(f)
 }
 async function lookup(f){
  // The recorder writes a constant factory date to the AVI header.
  if(/\.(avi|mov|mp4)$/i.test(f.name)){
   const d=new Date(f.lastModified)
   if(!f.lastModified||!Number.isFinite(d.getTime()))return {}
   const two=n=>String(n).padStart(2,'0')
   return {'File modified':d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())+' '+two(d.getHours())+':'+two(d.getMinutes())+':'+two(d.getSeconds())}
  }
  if(/\.jpe?g$/i.test(f.name))return metadata(f)
  // Use the same pairing checks as the viewer, including JPEG-only records.
  const {paired}=await card.metadata(f)
  const jpeg=paired?await metadata(paired):{}
  if(jpeg['Camera clock'])return {...jpeg,'Time source':'Paired JPEG'}
  return {...jpeg,...await metadata(f)}
 }
 function info(f){
  if(!times.has(f))times.set(f,lookup(f).catch(()=>({})))
  return times.get(f)
 }
 async function index(files,active,progress){
  let next=0,done=0
  const entries=new Array(files.length)
  async function worker(){
   while(active()&&next<files.length){
    const i=next++,file=files[i]
    const labels=await info(file)
    const time=labels['Camera clock']||labels['File modified']||''
    entries[i]={file,time,day:time.slice(0,10)||'unknown'}
    if(++done%20===0&&active())progress(done)
   }
  }
  await Promise.all(Array.from({length:Math.min(3,files.length)},worker))
  return active()?entries:null
 }
 return {info,index}
}

const dayFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
export const dayLabel=day=>day==='unknown'?'Date unknown':dayFormat.format(new Date(day+'T00:00:00Z'))
const names=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
export function ordered(entries,oldest){
 const direction=oldest?1:-1
 return entries.slice().sort((a,b)=>{
  if(!a.time&&b.time)return 1
  if(a.time&&!b.time)return -1
  if(a.time===b.time)return direction*names.compare(a.file.name,b.file.name)
  return a.time<b.time?-direction:direction
 })
}
