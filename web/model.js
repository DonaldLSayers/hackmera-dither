import {strToU8, strFromU8} from 'fflate'
import {gbPalettes,ditherPalettes} from './retro-palettes.js'
import {retroIcon} from './retro-icon.js'
export const colours=['red','orange','yellow','green','aqua','blue','purple','magenta']
export const controls = {
 brightness:['Brightness',-64,64], contrast:['Contrast',-80,80],
 shadows:['Shadows',-64,64], highlights:['Highlights',-64,64], fade:['Fade',0,76],
 saturation:['Saturation',-100,100], warmth:['Warmth',-40,40], tint:['Tint',-40,40],
 cool:['Cool shadows',-48,48], amber:['Warm highlights',-48,48],
 grain:['Strength',-128,48], size:['Size',1,4], vignette:['Vignette',0,90],
 red:['Red',-40,40], green:['Green',-40,40], blue:['Blue',-40,40],
 exposure:['Exposure',-9,9],black:['Black point',-64,64],white:['White point',-64,64],
 mid:['Midtones',-64,64],toe:['Shadow curve',-64,64],shoulder:['Highlight roll-off',-64,64],
 vibrance:['Vibrance',-100,100],sharp:['Softness / sharpening',-48,64],clarity:['Clarity',-64,64],denoise:['Noise reduction',0,64],
 shadowHue:['Shadow hue',0,23],shadowTone:['Shadow intensity',0,64],lightHue:['Highlight hue',0,23],
 lightTone:['Highlight intensity',0,64],balance:['Balance',-100,100],texture:['Texture',-64,64],
 ...Object.fromEntries(colours.flatMap(k=>[[k+'Hue',['Hue',-30,30]],[k+'Sat',['Saturation',-100,100]],[k+'Lum',['Luminance',-64,64]]]))
}
export const stock=['Normal','Warm','Cool','Monochrome','Film strip','Retro desktop','Stickers','1987','Pixel red','Pixel blue','Pixel yellow','Pixel grey']
export const soundSlots=[
 ['Startup sound',0x164600,6144,8000,8],['Shutdown sound',0x162400,8704,8000,8],['Shutter sound',0x15fc00,5632,11025,8],
 ['Button clicks',0x123200,2048,8000,8],['System beep',0x121e00,4096,11025,16]
]
export const defaultLook=()=>Object.fromEntries(Object.keys(controls).map(k=>[k,k==='size'?1:0]))
// Negative grain selects a Game Boy or palette dither mode in the camera's C code.
export const retroModes=['Game Boy Camera','Palette · Bayer','Palette · Sierra Lite','Palette · Atkinson']
export const retroPalettes=mode=>mode?ditherPalettes:gbPalettes
export const retroGrain=(mode,palette)=>-1-(mode*32+palette)
export const retroOf=look=>look.grain<0?{mode:-1-look.grain>>5,palette:-1-look.grain&31}:null
export const pixelSizes=mode=>['Fine',mode?'Classic':'Wide','Chunky',mode?'Huge':'8:7']
const retro=(mode,id,size)=>({size,grain:retroGrain(mode,retroPalettes(mode).findIndex(p=>p.id===id))})
export const grainSizes=['Fine','Soft','Bold','Coarse']
export function adjustmentName(k){
 if(k==='grain')return 'Grain strength'
 if(k==='size')return 'Grain size'
 const colour=colours.find(c=>k.startsWith(c)&&k!==c)
 return colour?colour[0].toUpperCase()+colour.slice(1)+' '+controls[k][0].toLowerCase():controls[k][0]
}
export function adjustmentValue(k,value){
 if(k==='size')return grainSizes[value-1]
 if(k==='exposure')return +(value/3).toFixed(2)+' EV'
 if(k==='lightHue'||k==='shadowHue')return value*15+'°'
 return String(value)
}
export const defaultSettings=()=>({start:0,flash:0,remember:true,raw:false,detail:true,sounds:Array(5).fill(true),stock:stock.map((_,i)=>i===0)})
export const palette=['#191d1b','#fff5dc','#ffbf26','#ef512c','#fa96ae','#697fc6','#80c89d','#18655b','#af7443','#808379']
export function art(i=0){
 const pixels=Array(256).fill(null)
 const put=(x,y,n)=>pixels[16*y+x]=palette[n]
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){
  if(i===0){ // a sun sinking behind the water
   if((x-7.5)**2+(y-7.5)**2<32 && y<=9) put(x,y,y>=7?3:2)
   if(y===10 || (y===12&&x>1&&x<14) || (y===14&&x>=5&&x<11))put(x,y,x>4&&x<11?3:7)
  }else if(i===1){
   if(y>=9-Math.round(Math.sin(x*.45)*2)) put(x,y,6)
   if(y>=11-Math.round(Math.cos(x*.4)*2)) put(x,y,7)
   if((x-11)**2+(y-4)**2<6) put(x,y,2)
  }else if(i===2){
   if((x-7.5)**2+(y-7.5)**2<47)put(x,y,(x+y)%2?0:9)
   if(Math.abs(x-8)*Math.abs(y-6)<3 && Math.abs(x-8)+Math.abs(y-6)<6)put(x,y,1)
  }else if(i===3){
   if((x-6)**2+(y-7)**2<40&&(x-9)**2+(y-5)**2>=25)put(x,y,5)
   if((Math.abs(x-12)+Math.abs(y-5)<2)||(x===13&&y===11))put(x,y,3)
  }else if(i===6){ // handheld console
   if(x>=3&&x<=12&&y>=1&&y<=14)put(x,y,9)
   if(x>=4&&x<=11&&y>=2&&y<=7)put(x,y,x===4||x===11||y===2||y===7?0:6)
   if((x===5&&y>=9&&y<=11)||(y===10&&x>=4&&x<=6))put(x,y,0)
   if((x===9&&y===11)||(x===11&&y===9))put(x,y,3)
  }else if(i===7){ // dither ramp
   if(x>=1&&x<=14&&y>=2&&y<=13)put(x,y,(x<5?(x+y)%4===0&&y%2===0:x<8?(x+y)%2===0:x<12?!((x+y)%4===0&&y%2===0):true)?1:3)
  }else if(i===5){
   if(x>=2&&x<=13&&y>=2&&y<=14)put(x,y,x===2||x===13||y===2||y===14?1:0)
   if(x>=5&&x<=10&&y===1)put(x,y,9)
   if(x>=3&&x<=12&&(y===4||y===12))put(x,y,9)
   if(y>=6&&y<=10&&(x===y-1||x===15-y))put(x,y,1)
  }else if(x>=2&&x<=13&&y>=1&&y<=14){
   put(x,y,y===1||y===14||x===2||x===13?0:2)
   if(x>2&&x<13&&y>=6&&y<11)put(x,y,3)
   if(x>3&&x<8&&y===3)put(x,y,1)
  }
 }
 return pixels
}
export function film(name,i,params={},id=crypto.randomUUID()){
 return {name,id,enabled:true,icon:art(i),look:{...defaultLook(),...params}}
}
const retroFilm=(name,look,id)=>withPaletteIcon({...film(name,6,look,id)})
export const starters=()=>[
 retroFilm('Game Boy',retro(0,'gb_green',4),'gameboy'),
 retroFilm('GB Pocket',retro(0,'grayscale',4),'gbpocket'),
 retroFilm('Game Boy Wide',retro(0,'gb_green',2),'gameboywide'),
 retroFilm('Sweetie 16',retro(2,'sweetie16',1),'sweetie16'),
 retroFilm('Endesga 32',retro(2,'endesga_32',1),'endesga32'),
 retroFilm('Oil 6',{...retro(3,'oil6',1),shadows:24,contrast:12},'oil6'),
 retroFilm('Harvest Dusk',retro(3,'harvest_dusk',2),'harvestdusk'),
 retroFilm('Golden Days',{...retro(3,'golden_days',1),shadows:24,contrast:12},'goldendays'),
 film('Try-X 400',5,{contrast:24,shadows:-6,highlights:-9,saturation:-100,grain:22,size:2,vignette:9,sharp:-12,denoise:21,toe:14,shoulder:22},'tryx400')
]
export const cameraName=name=>name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[łŁ]/g,'L').toUpperCase().replace(/[^A-Z0-9 .-]/g,'?')
export const namesafe=(name)=>name.trim().replace(/[\x00-\x1f<>:"/\\|?*]+/g,'-').replace(/\.+$/g,'')||'Untitled'
export function validate(f){
 if(!f||typeof f.name!=='string'||!f.name.trim()||[...f.name].length>40||/[\x00-\x1f]/.test(f.name))throw Error('Use a name of 1–40 characters.')
 if(!Array.isArray(f.icon)||f.icon.length!==256||!f.icon.every(p=>p===null||typeof p==='string'&&/^#[a-f0-9]{6}$/i.test(p)))throw Error('Invalid 16 × 16 icon.')
 const look={}
 for(const [k,[label,min,max]] of Object.entries(controls)){
  const v=f.look?.[k]===undefined&&extra.includes(k)?0:f.look?.[k]
  if(!Number.isInteger(v)||v<min||v>max||(k==='grain'&&v<0&&!retroPalettes(-1-v>>5)[-1-v&31]))throw Error('Invalid simulation setting for '+label+'.')
  look[k]=v
 }
 return {id:typeof f.id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(f.id)?f.id:crypto.randomUUID(),enabled:f.enabled!==false,name:f.name.trim(),icon:f.icon,look}
}
const base=Object.keys(controls).slice(0,16),extra=Object.keys(controls).slice(16)
export const lookBytes=look=>Int8Array.from(base,k=>look[k])
export const extraBytes=look=>Int8Array.from(extra,k=>look[k])
export const cardId=id=>/^card_[a-f0-9]{8}$/.test(id)?parseInt(id.slice(5),16):(checksum(strToU8(id))|0x80000000)>>>0
export function checksum(bytes){
 let h=2166136261
 for(const x of bytes)h=Math.imul(h^x,16777619)>>>0
 return h
}
// The camera keeps 16-bit colour, so compare icons at that depth.
const iconKey=icon=>icon.map(p=>{const n=p?parseInt(p.slice(1),16):0;return p?rgb565(n>>16,n>>8&255,n&255)||1:0}).join()
// Give a dither mode the icon of its palette. `before` is the look the current icon
// was made for. An icon the user drew is never replaced.
export function withPaletteIcon(f,before=f.look){
 const was=retroOf(before),now=retroOf(f.look),key=iconKey(f.icon)
 const automatic=[art(4),art(6),art(7),...(was?[retroIcon(was.mode,was.palette)]:[])].some(i=>iconKey(i)===key)
 if(automatic&&(now||was))f.icon=now?retroIcon(now.mode,now.palette):art(4)
 return f
}
export function rgb565(r,g,b){return (r>>3)<<11 | (g>>2)<<5 | b>>3}
export function encodeConfig(films,settings){
 const list=films.map(validate).filter(f=>f.enabled)
 if(list.length>16)throw Error('Enable up to 16 film simulations at a time.')
 if(!Array.isArray(settings.stock)||settings.stock.length!==12||!settings.stock[0]||
    settings.sounds?.length!==5||![0,1,2].includes(settings.start)||![0,1,2].includes(settings.flash))throw Error('Invalid camera settings.')
 const extended=list.some(f=>extraBytes(f.look).some(Boolean))
 const data=new Uint8Array(8864+(extended?640:0)),d=new DataView(data.buffer)
 data.set(strToU8(extended?'HMF2':'HMF1'))
 data[19]=settings.target==='v008'?8:settings.target==='v012'?12:0
 data[17]=settings.target!=='v012'&&(settings.detail??true)?1:0
 data[20]=settings.defer?1:0
 data[21]=settings.generation||0
 d.setUint32(24,settings.active||0,true)
 if(new Set(list.map(f=>cardId(f.id))).size!==list.length||list.some(f=>cardId(f.id)<0x80000000))throw Error('Duplicate or invalid simulation ID.')
 const mask=flags=>flags.reduce((m,x,i)=>m|(x?1<<i:0),0)
 data.set([list.length,settings.start,settings.flash,settings.remember?1:0,settings.raw?1:0,mask(settings.sounds)],8)
 d.setUint16(14,mask(settings.stock),true)
 list.forEach((f,i)=>{
  const at=32+i*552
  d.setUint32(at,cardId(f.id),true)
  if(extended)data.set(extraBytes(f.look),8864+i*40)
  const label=cameraName(f.name)
  data.set(strToU8(label.slice(0,19)),at+4)
  data.set(lookBytes(f.look),at+24)
  const icon=f.icon.some(Boolean)?f.icon:art(4)
  icon.forEach((p,j)=>{
   const n=p?parseInt(p.slice(1),16):0
   d.setUint16(at+40+2*j,p?rgb565(n>>16,n>>8&255,n&255)||1:0,true)
  })
 })
 d.setUint32(4,checksum(data.subarray(8)),true)
 return data
}
const sig=Uint8Array.of(137,80,78,71,13,10,26,10)
export function crc(bytes){
 let c=-1
 for(const b of bytes){
  c^=b
  for(let i=0;i<8;i++)c=c>>>1 ^ (c&1?0xedb88320:0)
 }
 return ~c>>>0
}
function chunks(png){
 if(png.length>2e6||!sig.every((v,i)=>png[i]===v))throw Error('Choose a Hackmera simulation PNG.')
 const view=new DataView(png.buffer,png.byteOffset,png.length),parts=[]
 for(let i=8;i+12<=png.length;){
  const n=view.getUint32(i)
  if(i+12+n>png.length||parts.length>1024||view.getUint32(i+8+n)!==crc(png.subarray(i+4,i+8+n)))throw Error('The simulation PNG is damaged.')
  const type=strFromU8(png.subarray(i+4,i+8))
  parts.push({type,at:i,bytes:png.subarray(i+8,i+8+n)})
  i+=n+12
  if(type==='IEND'&&i===png.length)return parts
 }
 throw Error('Incomplete PNG.')
}
const marker='Hackmera\0\0\0\0\0'
export function embed(png,film){
 const pos=chunks(png).at(-1).at
 const encoded=strToU8(marker+JSON.stringify({schema:1,film:validate(film)}))
 const out=new Uint8Array(png.length+12+encoded.length),v=new DataView(out.buffer)
 out.set(png.subarray(0,pos)); v.setUint32(pos,encoded.length)
 out.set(strToU8('iTXt'),pos+4);out.set(encoded,pos+8)
 v.setUint32(pos+8+encoded.length,crc(out.subarray(pos+4,pos+8+encoded.length)))
 out.set(png.subarray(pos),pos+12+encoded.length)
 return out
}
export function extract(png){
 const items=chunks(png).filter(x=>x.type==='iTXt'&&x.bytes.length<16384&&strFromU8(x.bytes.subarray(0,marker.length))===marker)
 if(items.length!==1)throw Error('No unique recipe found. Choose the original exported PNG, or the JSON backup.')
 return parseRecipe(strFromU8(items[0].bytes.subarray(marker.length)))
}
export function parseRecipe(text){
 const v=JSON.parse(text)
 if(v.schema!==1)throw Error('Unsupported simulation format.')
 return validate(v.film)
}
