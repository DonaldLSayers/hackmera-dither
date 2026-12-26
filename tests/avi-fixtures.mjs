import {readFileSync} from 'node:fs'
// A real JPEG repeated via idx1, 4 s of silence, and intervening JUNK padding.
// No camera files, video encoder or network required.
export function aviFixture(){
 const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
 const join=(...items)=>Buffer.concat(items.map(i=>typeof i==='string'?Buffer.from(i):i))
 function chunk(tag,...parts){
  const data=join(...parts)
  return join(tag,word(data.length),data,Buffer.alloc(data.length%2))
 }
 const video=chunk('LIST','strl',chunk('strh','vidsmjpg',Buffer.alloc(12),word(1),word(30),word(0),word(120),Buffer.alloc(20)),
  chunk('strf',word(40),word(640),word(480),word(0x180001),'MJPG',Buffer.alloc(20)))
 const audio=chunk('LIST','strl',chunk('strh','auds',Buffer.alloc(52)),
  chunk('strf',word(65537),word(16000),word(32000),word(0x100002)))
 const head=chunk('LIST','hdrl',video,audio)
 const jpeg=readFileSync('web/public/sunset.jpg')
 const frame=chunk('00dc',jpeg)
 const pad=chunk('JUNK',Buffer.alloc(31))
 const sound=chunk('01wb',Buffer.alloc(32000))
 const data=chunk('LIST','movi',frame,pad,sound,sound,sound,sound)
 const index=[]
 for(let i=0;i<4;i++){
  for(let f=0;f<30;f++)index.push(join('00dc',word(16),word(4),word(jpeg.length)))
  index.push(join('01wb',word(16),word(4+frame.length+pad.length+i*sound.length),word(32000)))
 }
 return chunk('RIFF','AVI ',head,data,chunk('idx1',...index))
}
