// A small EXIF directory with a separate capture time. Keep real photos
// and real timestamps out of both the repository and browser tests.
export function stampJPEG(jpg,time,modified='2020:01:01 00:00:00',little=true){
 const data=Buffer.alloc(96),u16=(p,v)=>data[little?'writeUInt16LE':'writeUInt16BE'](v,p)
 const u32=(p,v)=>data[little?'writeUInt32LE':'writeUInt32BE'](v,p)
 data.write(little?'II':'MM')
 u16(2,42);u32(4,8);u16(8,2)
 const entry=(p,tag,type,size,offset)=>{u16(p,tag);u16(p+2,type);u32(p+4,size);u32(p+8,offset)}
 entry(10,306,2,20,56)
 entry(22,34665,4,1,38)
 u16(38,1)
 entry(40,36867,2,20,76)
 const tiff=data
 tiff.write(modified,56,19,'ascii');tiff.write(time,76,19,'ascii')
 const head=Buffer.from([255,225,0,0,69,120,105,102,0,0])
 head.writeUInt16BE(tiff.length+8,2)
 return Buffer.concat([jpg.subarray(0,2),head,tiff,jpg.subarray(2)])
}
