import {checksum,lookBytes,extraBytes,defaultLook,controls} from './model.js'

const samples=1280*720
export function decodeRaw(buf){
 const bytes=buf instanceof Uint8Array?buf:new Uint8Array(buf)
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const at=i=>v.getUint32(i,true),half=i=>v.getUint16(i,true)
 const word=i=>String.fromCharCode(...bytes.subarray(i,i+4))
 const demand=(ok,label='Unsupported or incomplete Charmera RAW.')=>{if(!ok)throw Error(label)}
 demand(bytes.length>=1152000 && bytes.length<=8*1024*1024)
 if(word(0)==='CR10'){
  demand(bytes.length===1164848 && [1,1280,720,8,1600].every((x,i)=>at(4+4*i)===x)&&at(28)===1164800)
  const end=32+1164800
  demand(word(end)==='END!'&&at(end+4)===checksum(bytes.subarray(32,end))&&at(end+8)===at(24)&&at(end+12)===1164800,'R10 integrity check failed.')
  return bytes.slice(32,32+1152000)
 }
 if(word(0)==='RF16'){
  demand(bytes.length===1165376 && at(4)===1 && at(8)===512 && at(12)===bytes.length &&
         at(24)===1280 && at(28)===720 && at(32)===1600 && at(36)===728 && at(40)===544 && at(44)===1164800)
  demand(at(16)===0&&at(20)===31&&at(48)===512&&at(52)===1165344&&
    at(0x64)===0&&at(0x68)===0&&at(0x6c)===1&&at(0x70)===0&&at(0x74)===0&&at(0x78)===0&&
    at(0x184)===1&&at(0x188)===0xa0,'The RF16 capture did not complete successfully.')
  const intact=(off,n)=>{
   for(let p=off;p<off+n;p+=4)if(at(p)!==0xa516a516)return false
   return true
  }
  demand(intact(512,32)&&intact(1165344,32),'RF16 guard check failed.')
  demand(intact(544+1152000,12800),'RF16 padding changed.')
  for(let y=0;y<720;y++)demand(!intact(544+y*1600,1600),'Unwritten RF16 row.')
  return bytes.slice(544,544+1152000)
 }
 demand(half(0)===0x4949 && half(2)===42,'Choose a Charmera DNG, R10, RF16 or a JPEG / PNG reference.')
 const offset=at(4),fields={}
 demand(offset>=8&&offset+2<=bytes.length&&half(offset)<=128)
 for(let i=0;i<half(offset);i++){
  const p=offset+2+i*12
  demand(p+12<=bytes.length)
  fields[half(p)]={type:half(p+2),count:at(p+4),value:at(p+8)}
 }
 const field=k=>fields[k]?.value
 demand(field(256)===1280&&field(257)===720&&field(258)===16&&field(259)===1&&field(262)===32803&&
    field(33422)===0x00010102&&fields[273]?.count===1&&field(279)===2*samples,
    'Only single-strip, uncompressed 1280 × 720 Charmera BGGR DNGs are supported.')
 const start=field(273)
 demand(start>=offset+2+half(offset)*12&&start+2*samples<=bytes.length)
 demand(field(50717)===1023 || field(50717)===1007,'Unsupported white level. Use a single Charmera exposure.')
 const result=new Uint8Array(1152000)
 for(let i=start,p=0;p<result.length;i+=8,p+=5){
  const a=half(i),b=half(i+2),c=half(i+4),d=half(i+6)
  if((a|b|c|d)>1023)throw Error('Sample outside the 10-bit range.')
  result[p]=a;result[p+1]=a>>8|b<<2;result[p+2]=b>>6|c<<4;result[p+3]=c>>4|d<<6;result[p+4]=d>>2
 }
 return result
}
export async function makeEngine(binary){
 const {instance:{exports:e}}=await WebAssembly.instantiate(binary,{})
 const base=Number(e.__heap_base.value),raw=base,work=raw+1152000,gp=work+e.hm_scratch(),copy=gp+1036800,rgba=copy+1036800,settings=rgba+960*720*4
 const pages=Math.ceil((settings+56-e.memory.buffer.byteLength)/65536)
 if(pages>0)e.memory.grow(pages)
 const mem=new Uint8Array(e.memory.buffer)
 let w=800,h=600
 return {
  raw(input,width=800){
   if(input.length!==1152000 || ![800,960].includes(width))throw Error('Incorrect RAW geometry.')
   mem.set(input,raw); if(!e.hm_raw(raw,gp,width,work))throw Error('Could not develop frame.')
   w=width;h=w*3/4
  },
  rgba(input){
   if(input.length!==800*600*4)throw Error('Incorrect photo dimensions.')
   w=800;h=600
   mem.set(input,rgba);e.hm_from_rgba(rgba,gp,w,h)
  },
  render(look=defaultLook(),packed=false,legacy=false){
   const n=w*h*1.5
   mem.copyWithin(copy,gp,gp+n)
   mem.set(lookBytes(look),settings)
   mem.set(extraBytes(look),settings+16)
   if(!(legacy?e.hm_legacy(copy,w,h,settings):e.hm_grade(copy,w,h,settings,settings+16)))throw Error('Invalid simulation settings.')
   if(packed)return mem.slice(copy,copy+n)
   e.hm_to_rgba(copy,rgba,w,h)
   return new Uint8ClampedArray(mem.buffer,rgba,4*w*h)
  }
 }
}

// Optional metadata for a matching development. The sensor strip remains usable
// when a third-party DNG editor has removed or changed this field.
export function shotInfo(bytes){
 try{
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(v.getUint32(0,true)!==0x002a4949)return null
  const p=v.getUint32(4,true),n=v.getUint16(p,true)
  if(n>128)return null
  for(let i=0;i<n;i++){
   const k=p+2+12*i
   if(v.getUint16(k,true)!==270||v.getUint16(k+2,true)!==2||![70,150].includes(v.getUint32(k+4,true)))continue
   const start=v.getUint32(k+8,true)
   const desc=String.fromCharCode(...bytes.slice(start,start+v.getUint32(k+4,true)))
   const m=/^Hackmera[12]\/(800|960)\/(\d\d)\/([ A-Z0-9.\-?]{19})\/([a-f0-9]{32}(?:[a-f0-9]{80})?)\0$/.exec(desc)
   if(!m||desc.length!==(desc[8]==='1'?70:150))return null
   const width=+m[1],mode=+m[2],name=m[3].trim()
   if(mode<12)return {width,mode}
   if(mode>27||!name)return null
   const data=Int8Array.from(m[4].match(/../g),s=>parseInt(s,16))
   const look=Object.fromEntries(Object.keys(defaultLook()).map((k,i)=>[k,data[i]??0]))
   if(!Object.entries(look).every(([k,n])=>n>=controls[k][1]&&n<=controls[k][2]))return null
   return {width,mode,name,look,...(desc[8]==='1'?{legacy:true}:{})}
  }
 }catch{return null}
 return null
}
