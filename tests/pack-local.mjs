// Optional offline test against lawfully obtained reference files. Does not
// write a firmware file or contact a camera, host or website.
import {readFileSync as file,readdirSync as ls} from 'node:fs'
import assert from 'node:assert/strict'
import {pack,packRestore,classify,makeWav} from '../web/kit.js'
import {starters,defaultSettings,soundSlots} from '../web/model.js'
const manifest=JSON.parse(file('web/public/kit/manifest.json'))
for(const target of ['v008','v012']){
 const root='.research/repos/charmera-firmware-'+(target==='v008'?'v008_test':'v012')+'/'
 const base=file(root+ls(root).find(n=>n.endsWith('.bin')))
 assert.equal(await classify(base),target)
 const original=Buffer.from(base),module=file('web/public/kit/'+target+'.arm')
 const args={target,module,base,manifest,films:starters(),settings:defaultSettings()}
 const first=await pack(args)
 const ready=await packRestore(args)
 assert.deepEqual(ready.files,first.restore)
 assert.deepEqual(Object.keys(ready.files),['HACK.BIN',ready.name])
 const broken=structuredClone(manifest)
 broken[target].loader=manifest[target==='v008'?'v012':'v008'].loader
 await assert.rejects(pack({...args,manifest:broken}),/loader/)
 for(const assets of [{logo:Buffer.alloc(10)},{2:Buffer.alloc(55)}])await assert.rejects(pack({...args,assets}),/Invalid/)
 const assets=Object.fromEntries(soundSlots.map((_,i)=>[i,makeWav(new Float32Array(40000),i)]))
 const src=base.subarray(0x161600,0x162400)
 assets.logo=src.subarray(0,src.indexOf(Buffer.from([255,217]))+2)
 const kit=await pack({...args,settings:{...args.settings,defer:true},assets})
 assert.deepEqual(original,base)
 assert.deepEqual(kit.restore,first.restore)
 const get=files=>Object.entries(files).find(([name])=>name.startsWith('JH_'))
 const [beforeName,before]=get(first.install),[afterName,after]=get(kit.install)
 assert.notEqual(beforeName,afterName)
 assert.equal(before.length,0x169000)
 assert.equal(after.length,before.length)
 const [restoreName,restore]=get(kit.restore)
 assert.deepEqual(Buffer.from(restore),base.subarray(0,0x169000))
 for(const [name,b] of [[beforeName,before],[afterName,after],[restoreName,restore]]){
  assert.equal(Buffer.from(b.subarray(0x218d0,0x218dc)).toString(),name.slice(7,19))
  assert.equal(parseInt(name.slice(-12,-4),16),b.reduce((a,b)=>a+b,0))
 }
 const ranges=[[0x61bc+512,4],[0x161600,3584],...soundSlots.map(([,at,n])=>[at,n])]
 for(let j=0;j<before.length;j++){
  if(before[j]!==after[j])assert.ok(ranges.some(([at,n])=>j>=at&&j<at+n))
  if(before[j]!==base[j])assert.ok(j>=0x21824&&j<0x218dc)
 }
 const changed=Buffer.from(base);changed[50000]^=1
 await assert.rejects(pack({...args,base:changed}),/Unrecognised/)
 console.log('PASS',target,'local installation and recovery, image and all sound slots, changed-byte bounds and swapped loader')
}
