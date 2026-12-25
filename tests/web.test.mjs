import {starters} from './fixtures.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {defaultLook,defaultSettings,encodeConfig,art,validate,checksum,embed,extract,lookBytes,controls} from '../web/model.js'
import {pack,classify,identifyJPEG,makeWav,writeCard,latest} from '../web/kit.js'
import {decodeRaw,makeEngine} from '../web/engine.js'

const files='web/public/kit/'
const module=read(files+'v008.arm'),manifest=JSON.parse(read(files+'manifest.json'))
const films=starters(),settings=defaultSettings()
const req={target:'v008',module,manifest,films,settings}
test('Linux connector only accepts the corresponding published modules',()=>{
 const app=read('web/public/hackmera-connect.py','utf8')
 for(const [target,info] of Object.entries(manifest))assert.ok(app.includes("'"+target+"': '"+info.sha256+"'"))
})
test('New v008 cards keep high detail and JPEG only, with independent overrides',async()=>{
 for(const [opts,detail,raw] of [[{},1,0],[{detail:false},0,0],[{raw:true},1,1],[{detail:false,raw:true},0,1]]){
  const {files}=await pack({...req,settings:{...defaultSettings(),...opts}})
  assert.equal(files['HACKMERA.DAT'][17],detail)
  assert.equal(files['HACKMERA.DAT'][12],raw)
 }
 const {files:later}=await pack({...req,target:'v012',module:read(files+'v012.arm')})
 assert.equal(later['HACKMERA.DAT'][17],0)
 assert.equal(later['HACKMERA.DAT'][12],0)
})
test('Card configuration matches the C layout and signed controls',()=>{
 const b=encodeConfig(films,settings),d=new DataView(b.buffer)
 assert.equal(b.length,8864);assert.equal(d.getUint32(4,true),checksum(b.subarray(8)))
 assert.deepEqual([...b.slice(8,16)],[4,0,0,1,0,31,255,15])
 assert.deepEqual([...new Int8Array(b.buffer,32+552+24,16)],[...lookBytes(films[1].look)])
 assert.equal(encodeConfig(films.map(f=>({...f,enabled:false})),settings)[8],0)
 assert.throws(()=>encodeConfig(Array(17).fill(films[1]),settings))
 assert.throws(()=>encodeConfig([],{...settings,stock:Array(12).fill(false)}))
})
test('PNG metadata preserves Unicode and the complete icon, rejects corruption',()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
 const f={...films[2],name:'Łódź 400',icon:art(4)}
 const b=embed(png,f)
 assert.deepEqual(extract(b),f)
 b[70]^=1
 assert.throws(()=>extract(b),/damaged/)
 assert.throws(()=>extract(png),/recipe/)
 assert.throws(()=>validate({...f,icon:['red']}))
 assert.throws(()=>validate({...f,look:{...f.look,size:-1}}))
})
test('Card export is independent of proprietary firmware',async()=>{
 const kit=await pack(req)
 assert.deepEqual(Object.keys(kit.files),['HACK.BIN','HACKMERA.DAT'])
 assert.equal(kit.files['HACK.BIN'].length,65536)
 assert.equal(kit.files['HACKMERA.DAT'].length,8864)
 await assert.rejects(pack({...req,module:Buffer.alloc(65536)}),/integrity/)
 await assert.rejects(pack({...req,target:'v012',settings:{...settings,raw:true}}),/RAW/)
 await assert.rejects(classify(Buffer.alloc(2097152)),/Unrecognised/)
 await assert.rejects(classify(module),/Select/)
 assert.equal(await identifyJPEG(module),null)
})
test('Browser refuses an uninstalled card, wrong build, pending update and truncated write',async()=>{
 let note='Hackmera dev v008 at 00120000\r\nReady.\r\n',names=[],truncate=false
 const store={}
 const dir={
  keys:async function*(){yield* names},
  async getFileHandle(n){return {
   getFile:async()=>new Blob([n==='HACKLOG.TXT'?note:store[n]]),
   async createWritable(){return {write:async data=>{store[n]=truncate?data.slice(1):data},close:async()=>{}}}
  }}
 }
 const {files}=await pack(req)
 await assert.rejects(writeCard(dir,files,'v012'))
 names=['jh_5408.bin'];await assert.rejects(writeCard(dir,files,'v008'))
 names=[];truncate=true;await assert.rejects(writeCard(dir,files,'v008'),/Read-back/)
 truncate=false;await writeCard(dir,files,'v008')
 assert.deepEqual(store,files)
 note='';await assert.rejects(writeCard(dir,files,'v008'))
})
test('Latest photo ignores non-camera file names and subfolders',async()=>{
 const dir={getDirectoryHandle:async()=>({entries:async function*(){
  for(const name of ['PICT0055.DNG','PICT0002.DNG','tmp.DNG','PICT0900.jpg'])yield [name,{kind:'file',getFile:async()=>name}]
 }})}
 assert.equal(await latest(dir,true),'PICT0055.DNG')
 assert.equal(await latest(dir,false),'PICT0900.jpg')
})
test('Sound slots cap duration, set sample rate and fade the end',()=>{
 const out=makeWav(new Float32Array(40000).fill(.75),4),d=new DataView(out.buffer)
 assert.equal(out.length,4096);assert.equal(d.getUint32(24,true),11025)
 assert.equal(d.getUint16(34,true),16);assert.equal(d.getInt16(out.length-2,true),0)
})
test('Both packed formats and DNG preserve the same 10-bit values',()=>{
 const raw=new Uint8Array(1152000)
 for(let i=0;i<raw.length;i++)raw[i]=(i*77)&255
 const b=new Uint8Array(1164848),v=new DataView(b.buffer)
 b.set(Buffer.from('CR10'));[1,1280,720,8,1600,17,1164800].forEach((x,i)=>v.setUint32(4+4*i,x,true))
 b.set(raw,32);b.set(Buffer.from('END!'),b.length-16)
 ;[checksum(b.subarray(32,b.length-16)),17,1164800].forEach((x,i)=>v.setUint32(b.length-12+4*i,x,true))
 assert.deepEqual(decodeRaw(b),raw)
 b[33]^=1;assert.throws(()=>decodeRaw(b),/integrity/)
 const rf=new Uint8Array(1165376),r=new DataView(rf.buffer)
 rf.set(Buffer.from('RF16'));[1,512,rf.length,0,31,1280,720,1600,728,544,1164800,512,1165344].forEach((x,i)=>r.setUint32(4+4*i,x,true))
 for(const off of [512,544+1164800])for(let i=0;i<32;i+=4)r.setUint32(off+i,0xa516a516,true)
 r.setUint32(0x6c,1,true);r.setUint32(0x184,1,true);r.setUint32(0x188,0xa0,true)
 for(let i=544+1152000;i<1165344;i+=4)r.setUint32(i,0xa516a516,true)
 rf.set(raw,544)
 assert.deepEqual(decodeRaw(rf),raw)
 for(const [offset,error] of [[16,/complete/],[512,/guard/],[1165200,/padding/]]){
  rf[offset]^=1;assert.throws(()=>decodeRaw(rf),error);rf[offset]^=1
 }
 for(let i=544;i<544+1600;i+=4)r.setUint32(i,0xa516a516,true)
 assert.throws(()=>decodeRaw(rf),/Unwritten/)
 const header=read('firmware/mods/dng_header.h','utf8').split('{')[1].match(/[0-9]+/g)
 const dng=new Uint8Array(header.length+1843200),view=new DataView(dng.buffer)
 dng.set(header.map(Number))
 for(let i=0;i<921600;i++){
  const j=i*10>>3
  view.setUint16(header.length+i*2,((raw[j]|raw[j+1]<<8)>>(i*10&7))&1023,true)
 }
 assert.deepEqual(decodeRaw(dng),raw)
 dng[header.length+1]=255;assert.throws(()=>decodeRaw(dng),/10-bit/)
 assert.throws(()=>decodeRaw(new Uint8Array(64)))
})
test('Compiled image engine is deterministic and covers both 4:3 modes',async()=>{
 const engine=await makeEngine(read(files+'film.wasm'))
 const raw=new Uint8Array(1152000).fill(85)
 for(const width of [800,960]){
  engine.raw(raw,width)
  const base=engine.render(defaultLook(),true),result=engine.render(films[1].look,true)
  assert.equal(base.length,width*width*9/8)
  assert.notDeepEqual(base,result)
  assert.deepEqual(base,engine.render(defaultLook(),true))
  assert.deepEqual(result,engine.render(films[1].look,true))
  for(const limit of [1,2])assert.equal(engine.render(Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v[limit]]))).length,width*width*3)
 }
})
test('Staged installation never writes a trigger and only discloses its name after a clean read-back',async()=>{
 const {stageCard}=await import('../web/kit.js')
 const install=(await pack(req)).files,store={}
 const name='JH_5408202612250101_00000000.bin'
 install[name]=new Uint8Array(0x169000)
 const dir={getDirectoryHandle:async()=>({}),keys:async function*(){yield* Object.keys(store)},async getFileHandle(n){return {
  getFile:async()=>new Blob([store[n]]),
  async createWritable(){return {write:async data=>{store[n]=data.slice()},close:async()=>{}}}
 }}}
 assert.equal(await stageCard(dir,install),null)
 assert.ok('HMXFER.DAT' in store&&!(name in store))
 await assert.rejects(stageCard(dir,install),/Existing/)
 assert.equal(await stageCard(dir,install,true),name)
 store['HMXFER.DAT'][0]^=1
 await assert.rejects(stageCard(dir,install,true),/mismatch/)
 store[name]=new Uint8Array()
 await assert.rejects(stageCard(dir,install,true),/Remove existing/)
})
