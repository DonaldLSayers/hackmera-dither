// 16 x 16 icons drawn with a mode's own palette.
import {gbPalettes,ditherPalettes} from './retro-palettes.js'
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
const bayer=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]
// A handheld whose screen and buttons use the four shades.
function handheld([a,b,c,d]){
 const px=Array(256).fill(null),put=(x,y,k)=>px[16*y+x]=k
 for(let y=1;y<15;y++)for(let x=3;x<13;x++)put(x,y,'#c9c9c0')
 for(let y=2;y<9;y++)for(let x=4;x<12;x++)put(x,y,d)
 // Lightest to darkest across the screen, with a dithered step between shades
 for(let y=3;y<8;y++)for(let x=5;x<11;x++)put(x,y,[a,(y&1)?a:b,b,(y&1)?c:b,c,(y&1)?c:d][x-5])
 for(const [x,y] of [[5,10],[4,11],[5,11],[6,11],[5,12]])put(x,y,'#26262b')
 put(8,12,c);put(10,10,c)
 return px
}
// A sunset over water, dithered with the whole palette.
function sunset(colours){
 const px=Array(256).fill(null)
 const pal=colours.map(rgb)
 const near=(r,g,b)=>{
  let best=0,low=Infinity
  pal.forEach((p,i)=>{const d=2*(r-p[0])**2+4*(g-p[1])**2+3*(b-p[2])**2;if(d<low){low=d;best=i}})
  return colours[best]
 }
 for(let y=1;y<15;y++)for(let x=1;x<15;x++){
  const o=(bayer[y&3][x&3]-7.5)*5,t=(y-1)/8
  let c=y<10?[40+200*t,50+80*t,120-30*t]:[20+(y-10)*8,50+(y-10)*6,95-(y-10)*8]
  if((x-7.5)**2+(y-7.5)**2<17&&y<10)c=[255,235,150]
  if(y>=10&&(y&1)&&Math.abs(x-7.5)<4-(y-10)*.5)c=[250,190,110]
  px[16*y+x]=near(...c.map(v=>Math.max(0,Math.min(255,v+o))))
 }
 return px
}
export const retroIcon=(mode,palette)=>mode?sunset(ditherPalettes[palette].colours):handheld(gbPalettes[palette].colours)
