import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {completedInstaller,compatibleLoader} from '../web/kit.js'
import {software,validModule,linkedIdentity} from '../web/maintenance.js'
import {inspectCard} from '../web/card.js'
import {encodeConfig,defaultSettings} from '../web/model.js'

const releases=JSON.parse(file('web/public/kit/manifest.json'))
const current=target=>({installed:true,target,config:{target},version:releases[target].version,moduleHash:releases[target].sha256})
for(const [target,entry] of Object.entries(releases)){
 const other=target==='v008'?'v012':'v008'
 const module=file('web/public/kit/'+target+'.arm')
 test(target+' release matches its hardware, loader and version',async()=>{
  assert.equal(await validModule(module,target,entry),true)
  assert.equal(await validModule(module,other,entry),false)
  assert.equal(await validModule(module,target,{...entry,version:'0.0.0'}),false)
  const corrupt=Buffer.from(module)
  corrupt[0]^=1
  assert.equal(await validModule(corrupt,target,entry),false)
  assert.equal(await compatibleLoader(target,entry.loader),true)
  assert.equal(await compatibleLoader(other,entry.loader),false)
 })
 test(target+' only offers upgrades for known, matching older releases',()=>{
  const card=current(target)
  assert.equal(software(card,entry),'current')
  assert.equal(software({...card,settingsApplied:false},entry),'settings')
  for(const [moduleHash,version] of Object.entries(entry.previous)){
   assert.equal(software({...card,version,moduleHash},entry),'available')
   assert.equal(software({...card,version},entry),'restart')
   for(const change of [{version:'1.0.0'},{version:'0.10.0-dev'},{version:'custom'},{moduleHash:'unknown'},{installed:false},{config:{target:other}}])
    assert.equal(software({...card,version,moduleHash,...change},entry),'unknown')
   assert.equal(software({...card,version,moduleHash},releases[other]),'unknown')
  }
 })
 test(target+' cleanup excludes restores, ambiguous updates and damaged installers',async()=>{
  const data=Buffer.alloc(0x169000)
  data.set(Buffer.from(entry.loader,'hex'),0x21824)
  const stamp='202612250101'
  data.write(stamp,0x218d0)
  const sum=data.reduce((a,b)=>a+b,0).toString(16).padStart(8,'0').toUpperCase()
  const name='JH_5408'+stamp+'_'+sum+'.bin'
  const updates=[[name,new Blob([data])]]
  const card={...current(target),updates}
  assert.equal(await completedInstaller(card),name)
  for(const change of [{installed:false},{settingsApplied:false},{staged:true},{updates:[]},{updates:[...updates,...updates]},current(other)])
   assert.equal(await completedInstaller({...card,...change}),null)
  for(const otherName of ['JH_other.bin',name.replace(stamp,'202505201029'),name.replace(sum,'00000000')])
   assert.equal(await completedInstaller({...card,updates:[[otherName,updates[0][1]]]}),null)
  for(const index of [0,0x21824,0x218d0]){
   const bad=Buffer.from(data)
   bad[index]^=1
   assert.equal(await completedInstaller({...card,updates:[[name,new Blob([bad])]]}),null)
  }
 })
 test(target+' backup folders can be browsed but never linked as live cameras',async()=>{
  const log='Hackmera '+entry.version+' '+target+' at 12345678\r\nReady. Films 0.\r\n'
  const entries=[['HACK.BIN',module],['HACKLOG.TXT',log],['HACKMERA.DAT',encodeConfig([],{...defaultSettings(),target})],['backup.json','{}']]
  const card=await inspectCard(entries.map(([n,d])=>[n,new Blob([d])]))
  assert.equal(card.installed,false)
  assert.match(card.warning,/backup folder/)
 })
}
test('A managed link needs a valid card marker',()=>{
 assert.ok(linkedIdentity('Hackmera '+crypto.randomUUID()))
 for(const bad of [null,'','Hackmera unknown','Hackmera '+'-'.repeat(36)])assert.equal(linkedIdentity(bad),false)
})
test('Media return groups RAW pairs, excludes software and skips used numbers',async()=>{
 const {missingMedia}=await import('../web/media-transfer.js')
 const card={backup:[['HMETA/PICT0002.HMR'],['DCIM/pict0003.JPG']]}
 const files=['DCIM/PICT0001.jpg','RAW/PICT0001.DNG','HMETA/PICT0001.HMR','DCIM/PICT0002.jpg',
  'DCIM/PICT0003.JPG','VIDEO/VID0004.AVI','HACK.BIN','../../../DCIM/PICT0005.JPG','HACKMERA.DAT',
  'HMETA/PICT0006.HMR','JH_5408.bin','DCIM/PICT0007.EXE','HMLINK.ID'].map(p=>[p,300])
 const {shots,skipped}=missingMedia(card,{files})
 assert.equal(skipped,2)
 assert.deepEqual(shots.map(s=>s.name),['PICT0001.jpg','VID0004.AVI'])
 assert.deepEqual(shots[0].parts,files.slice(0,3))
 assert.throws(()=>missingMedia(card,{files:[...files,['DCIM/PICT0001.JPG',200]]}),/duplicate/)
})
