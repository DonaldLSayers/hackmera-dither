import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {defaultLook,defaultSettings,starters,retroOf,retroGrain,retroPalettes,validate,withPaletteIcon,film,encodeConfig,checksum,lookBytes,extraBytes,cardId} from '../web/model.js'
import {decodeConfig,decodeRecord,inspectCard,space,withoutSimulations} from '../web/card.js'
import {makeEngine,shotInfo} from '../web/engine.js'
import {exercised,starters as previous} from './fixtures.mjs'
import {syntheticDNG} from './dng.mjs'
const stamp=b=>{b.writeUInt32LE(checksum(b.subarray(8)),4);return b}
test('Targeted removals preserve other recipes, format and camera preferences, independent of browser settings',()=>{
 for(const films of [previous(),exercised()]){
  const configData=encodeConfig(films,{...defaultSettings(),target:'v008',defer:true,generation:255})
  const prefs=Buffer.alloc(28);prefs.write('HMS1');prefs.set(configData.slice(4,8),8)
  prefs.writeUInt32LE(4,12);prefs.writeUInt32LE(cardId(films[1].id),16);prefs.set([2,1,1,1,5,0,0],20)
  const config=decodeConfig(configData,[stamp(prefs)])
  const card={installed:true,configData,config}
  const remove=new Set([config.active,cardId(films[3].id)])
  const next=withoutSimulations(card,remove)
  assert.equal(next.length,configData.length)
  assert.equal(configData[8],4)
  const actual=decodeConfig(next,[prefs])
  assert.deepEqual(actual.films,[config.films[0],config.films[2]])
  assert.deepEqual(actual.settings,config.settings)
  assert.equal(actual.active,0)
  assert.equal(actual.generation,0)
  const remaining=decodeConfig(withoutSimulations(card,new Set([cardId(films[0].id)])))
  assert.equal(remaining.active,config.active)
  assert.equal(decodeConfig(withoutSimulations(card,new Set(films.map(f=>cardId(f.id))))).films.length,0)
  assert.throws(()=>withoutSimulations({...card,pending:true},remove))
  assert.throws(()=>withoutSimulations({...card,installed:false},remove))
  assert.throws(()=>withoutSimulations(card,new Set([123])))
 }
})
test('Both card layouts round-trip all controls, packed colours, IDs and sensor target',()=>{
 for(const films of [previous(),exercised(),starters()]){
  const opts={...defaultSettings(),target:'v008',active:cardId(films[0].id)}
  const data=encodeConfig(films,opts)
  const cfg=decodeConfig(data)
  assert.equal(cfg.films.length,films.length)
  assert.equal(cfg.target,'v008')
  assert.equal(cfg.active,opts.active)
  assert.deepEqual(cfg.films.map(f=>f.look),films.map(f=>f.look))
  assert.deepEqual(encodeConfig(cfg.films,opts),data)
  assert.throws(()=>decodeConfig(data.subarray(1)))
  data[data.length-1]^=1
  assert.throws(()=>decodeConfig(data))
 }
 assert.equal(starters().length,9)
 assert.equal(starters()[8].look.grain,22)
 for(const f of starters().slice(0,8)){
  const now=retroOf(f.look)
  assert.ok(now&&retroPalettes(now.mode)[now.palette],f.name)
  assert.equal(retroGrain(now.mode,now.palette),f.look.grain)
 }
 // Icons follow the palette, survive the card's 16-bit colour, and never replace a drawing.
 const mode=starters()[0],other={...mode,look:{...mode.look,grain:retroGrain(2,30)}}
 const back=decodeConfig(encodeConfig([mode],{...defaultSettings(),target:'v008'})).films[0]
 for(const f of [mode,back]){
  const next=withPaletteIcon({...f,look:other.look},mode.look)
  assert.deepEqual(next.icon,starters().find(x=>x.id==='sweetie16').icon)
 }
 const drawn=film('Mine',0,mode.look)
 assert.deepEqual(withPaletteIcon({...drawn,look:other.look},mode.look).icon,drawn.icon)
 // Palette 18 of the Game Boy modes does not exist.
 assert.throws(()=>validate({...starters()[0],look:{...starters()[0].look,grain:retroGrain(0,18)}}))
})
test('Newest intact matching camera preferences take priority including RAW off and extra detail',()=>{
 const data=encodeConfig(previous(),{...defaultSettings(),raw:true})
 const state=(seq,raw)=>{
  const b=Buffer.alloc(28);b.write('HMS1');b.set(data.slice(4,8),8)
  b.writeUInt32LE(seq,12);b.set([2,1,1,raw,5,0,1],20);return stamp(b)
 }
 const older=state(4,1),fresh=state(5,0)
 const c=decodeConfig(data,[fresh,older])
 assert.equal(c.settings.raw,false);assert.equal(c.settings.detail,true)
 assert.equal(c.settings.start,2);assert.equal(c.settings.flash,1);assert.deepEqual(c.settings.sounds,[true,false,true,false,false])
 fresh[25]^=1
 assert.equal(decodeConfig(data,[fresh,older]).settings.raw,true)
 fresh[8]^=1
 assert.equal(decodeConfig(data,[stamp(fresh)]).saved,false)
})
test('Unpaired JPEG records keep the historical recipe and reject stale sizes and incomplete writes',()=>{
 const b=Buffer.alloc(100),f=exercised()[0]
 b.write('HMR1');b.writeUInt32LE(130123,8);b[16]=12;b[19]=1;b.write('SUNSET 200',20);b.set(lookBytes(f.look),40);b.set(extraBytes(f.look),56);b[96]=3;b[97]=8
 const result=decodeRecord(stamp(b),130123)
 assert.equal(result.name,'SUNSET 200');assert.equal(result.width,960)
 assert.deepEqual(result.look,f.look);assert.equal(result.bars,3)
 assert.equal(result.jpegMs,null)
 b.writeUInt16LE(137,98)
 assert.equal(decodeRecord(stamp(b),130123).jpegMs,1370)
 assert.equal(decodeRecord(b,130124),null)
 b[45]^=1;assert.equal(decodeRecord(b,130123),null)
})
test('Capacity comes from the mounted card geometry and malformed values use the old estimate',async()=>{
 const entries=[['HMVOL.TXT',new File(['{"capacity":4000000000,"cluster":16384}'],'HMVOL.TXT')]]
 async function read(count,size){
  const log='Hackmera 0.2.1-dev v008 at 00120000\r\nVolume '+count+' clusters of '+size+' bytes.\r\nReady. Films 1.\r\n'
  return (await inspectCard([...entries,['HACKLOG.TXT',new File([log],'HACKLOG.TXT')]])).volume
 }
 assert.deepEqual(await read(900000,32768),{capacity:29491200000,cluster:32768})
 for(const [count,size] of [[0,512],[999999999,65536],[90000,3333],[1000,256]]){
  assert.deepEqual(await read(count,size),{capacity:4000000000,cluster:16384})
 }
})
test('An old DNG still describes its original grain algorithm',()=>{
 const b=syntheticDNG(),at=b.indexOf('Hackmera2/'),end=b.readUInt16LE(8)
 const k=Array.from({length:end},(_,i)=>10+i*12).find(i=>b.readUInt16LE(i)===270)
 b.writeUInt32LE(70,k+4);b[at+8]=49;b[at+69]=0
 const info=shotInfo(b)
 assert.equal(info.legacy,true);assert.deepEqual(info.look,previous()[1].look)
})
test('Identification avoids JPEGs with Hackmera companions on restored cards',async()=>{
 const entries=['DCIM/PICT0002.jpg','DCIM/PICT0001.jpg','HMETA/PICT0002.HMR'].map(path=>[path,new File([''],path.split('/')[1])])
 assert.equal((await inspectCard(entries)).sample.name,'PICT0001.jpg')
 entries.push(['RAW/PICT0001.DNG',new File([''],'PICT0001.DNG')])
 assert.equal((await inspectCard(entries)).sample,null)
 entries.push(['HMXFER.DAT',new File([''],'HMXFER.DAT')])
 const card=await inspectCard(entries)
 assert.equal(card.installed,false)
 assert.match(card.warning,/HMXFER.DAT.*new installer ZIP.*Restore/)
})
test('Installation includes only media while update backups preserve photo records as well',async()=>{
 const media=['SPIDCIM/PICT0001.jpg','SPIDCIM/100Kodak/IMG0004.JPG','SPIDCIM/100Kodak/VID0004.AVI','DCIM/100Kodak/PICT0001.jpg','DCIM/PICT0001.jpg','RAW/PICT0001.DNG','HMETA/PICT0001.HMR','VIDEO/VID0001.AVI']
 const extra=['HACK.BIN','HACKLOG.TXT','HMST0.DAT','HMXFER.DAT','notes/file.jpg','SPIDCIM/log.txt','VIDEO/log.txt','DCIM/note.txt','HMETA/log.txt']
 const card=await inspectCard([...media,...extra].map(name=>[name,new File(['x'],name.split('/').pop())]))
 assert.deepEqual(card.mediaFiles.map(([path])=>path),media.filter(path=>!path.startsWith('HMETA/')))
 assert.deepEqual(card.backup.map(([path])=>path),media)
 assert.equal(card.copiedPhotos.length,2)
 assert.equal(card.photos.length,2)
})
test('Older JPEG metadata stays unknown. No firmware guess from missing EXIF or file names',async()=>{
 const entries=['DCIM/PICT0002.jpg','DCIM/PICT0001.jpg','DCIM/VID0003.AVI'].map(name=>[name,new File(['JPEG'],name.split('/')[1])])
 const c=await inspectCard(entries)
 assert.equal(c.family,null);assert.equal(c.sample.name,'PICT0002.jpg');assert.equal(c.installed,false)
 assert.equal(c.videos.length,1);assert.equal(c.photos.length,2)
 assert.equal((await c.metadata(c.photos[0])).label,'Not recorded')
 assert.equal(space(c,true),null)
 c.volume={capacity:32000000000,cluster:32768}
 assert.ok(space(c,true).shots<space(c,false).shots)
})
test('Grain has no 4 or 8 pixel grid, preserves tone and gets coarser in both dimensions',async()=>{
 const engine=await makeEngine(file('web/public/kit/film.wasm'))
 const params={...defaultLook(),grain:22}
 const stats=(tone,size)=>{
  engine.rgba(new Uint8Array(800*600*4).fill(tone))
  const frame=engine.render({...params,size},true)
  let count=0,x=0,x2=0,v=0,z=0,grid=0,inner=0,countgrid=0
  for(let j=40;j<600;j+=2)for(let i=40;i<800;i++){
   const k=j/2*2400+i,n=frame[k]-tone
   count++;x+=n;x2+=n*n;v+=n*(frame[k-1]-tone);z+=n*(frame[k+1600]-tone)
   if(i%4===0){grid+=Math.abs(n+tone-frame[k-1]);countgrid++}else inner+=Math.abs(n+tone-frame[k-1])
  }
  assert.ok(Math.abs(x/count)<0.15)
  assert.ok(Math.abs(grid/countgrid/(inner/(count-countgrid))-1)<0.06)
  assert.ok(Math.abs(v/x2-z/x2)<0.025)
  return {r:v/x2,rms:Math.sqrt(x2/count)}
 }
 let last=0
 for(const size of [1,2,3,4]){
  const s=stats(128,size)
  assert.ok(s.r>last+.07);last=s.r
  assert.ok(s.rms>8&&s.rms<10)
  assert.ok(stats(6,size).rms<s.rms/2&&stats(249,size).rms<s.rms/2)
 }
})

test('An interrupted Kodak restore is identified even after removal of all Hackmera files',async()=>{
 const name='JH_5408202505201029_0852C329.bin'
 const scan=async(data,more=[])=>inspectCard([[name,new File([data],name)],...more.map(([n,d])=>[n,new File([d],n)])])
 const empty=await scan('')
 assert.equal(empty.pending,true)
 assert.equal(empty.restore.state,'empty')
 assert.equal(empty.target,null,'a filename must never identify the hardware')
 assert.match(empty.warning,/empty \(0 bytes\)/)
 assert.equal((await scan('truncated')).restore.state,'incomplete')
 assert.equal((await scan(new Uint8Array(0x169000))).restore.state,'damaged')
 assert.equal((await scan('',[['JH_old.bin','']])).restore.state,'mixed')
 assert.equal((await scan('',[['HMXFER.DAT','previous']])).restore.state,'mixed')
 assert.equal((await scan('',[['HACKLOG.TXT','Hackmera 0.2.4-dev v012 at address']])).restore.state,'conflict')
 assert.equal((await scan('',[['HACKMERA.DAT',encodeConfig([],{...defaultSettings(),target:'v012'})]])).restore.state,'conflict')
 const other=await inspectCard([['JH_OLD.bin',new File([],'JH_OLD.bin')]],null,true)
 assert.equal(other.restore,null)
 assert.equal(other.pending,true)
})
test('Restore log preamble preserves the sensor and rejects stale Ready text after a Stock mode fallback',async()=>{
 const name='JH_5408202505201029_0852C329.bin'
 const log='restore: '+name+' is not the expected factory image, ignored\r\nHackmera 0.2.4-dev v008 at 00120000\r\n'
 const inspect=message=>inspectCard([[name,''],['HACK.BIN',new Uint8Array(65536)],
  ['HACKMERA.DAT',encodeConfig([],{...defaultSettings(),target:'v008'})],
  ['HACKLOG.TXT',log+message+'Ready. Films 1. RAW support 1. Startup 0.\r\n']].map(([n,b])=>[n,new File([b],n)]))
 const normal=await inspect('')
 assert.equal(normal.installed,true)
 assert.equal(normal.pending,true)
 assert.equal(normal.target,'v008')
 assert.equal(normal.restore.state,'empty')
 const fallback=await inspect('HACKMERA.DAT invalid or missing. Stock mode.\r\nd config 12345678.\r\n')
 assert.equal(fallback.target,'v008')
 assert.equal(fallback.installed,false)
})
