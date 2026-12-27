import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read, readdirSync} from 'node:fs'
import {zipSync} from 'fflate'
import {checkPhoto, checkSoftware} from '../repair/checks.js'
import {pack} from '../web/kit.js'
import {defaultSettings} from '../web/model.js'

const file=(name,bytes)=>new File([bytes],name)
const check=(name,b)=>checkSoftware(file(name,b))
const zip=(entries,level=0)=>check('Downloads.zip',zipSync(entries,{level}))
const assets='web/public/kit/'
const moduleFor=target=>read(assets+target+'.arm')
const manifest=JSON.parse(read(assets+'manifest.json'))
const targets=Object.keys(manifest)

test('Only known startup labels and restore rejection state can be reported from a log',async()=>{
  const text='restore: FILE ignored\r\nHackmera 0.2.7-dev v008 at 00120000\r\nPRIVATE FILM NAME\r\n'
  const result=await check('HACKLOG.TXT',text)
  assert.match(result.text,/v008.*restore rejected/)
  assert.doesNotMatch(result.text,/FILE|PRIVATE|00120000/)
  assert.ok((await check('unrelated.txt',text)).caution)
})

test('Unknown JPEGs stay inconclusive and incomplete long headers never prompt for firmware',async()=>{
  const sample=new Uint8Array(1600)
  sample.set([255,216,255,192])
  for(const size of [610,800,1599]){
    const p=await checkPhoto(file('secret.JPG',sample.slice(0,size)))
    assert.ok(p.caution)
    assert.doesNotMatch(p.text,/v012|secret|OV9732/)
  }
  sample.set([255,254,0,17],21)
  const reads=[]
  const result=await checkPhoto({name:'a.jpg',size:1600,slice(start,n){
    reads.push(n)
    return new Blob([sample.subarray(start,n)])
  }})
  assert.deepEqual(reads,[624,1424])
  assert.ok(result.caution)
})

test('Reject sensor echoes and incomplete IDs without guessing the camera',async()=>{
  const scan=(addr,registers)=>check('sensor.txt',new Uint8Array([0xa7,1,1,addr,...registers]))
  const echo=Array.from({length:48},(_,k)=>k%32)
  assert.match((await scan(64,echo)).text,/echo/)
  const regs=Array(48).fill(44)
  regs[11]=9
  assert.match((await scan(60,regs)).text,/unconfirmed/)
  regs[10]=0x97;regs[11]=0x32
  assert.match((await scan(54,regs)).text,/consistent with OV9732/)
  assert.ok((await scan(54,regs.slice(0,40))).caution)
})

test('Separate standalone modules from updates and reject incomplete or unexpected ZIPs',async()=>{
  for(const target of targets)assert.equal((await check('HACK.BIN',moduleFor(target))).target,target)
  const z={'JH_5408202505201029_0852C329.bin':new Uint8Array(0),'HACK.BIN':moduleFor('v008')}
  assert.match((await zip(z)).text,/Empty software file/)
  assert.match((await zip(z,6)).text,/Extract/)
  assert.ok((await zip({'unrelated.txt':new Uint8Array()})).caution)
  assert.ok((await check('photos.zip',new Uint8Array(4194305))).caution)
  assert.ok((await check('test.zip','not a zip')).caution)
  assert.match((await check('HACK.BIN',new Uint8Array())).text,/Empty/)
})

test('Recognise each loader and flag a mixture of installer and card versions',async()=>{
  for(const target of targets){
    // Synthetic recognition fixture. No camera firmware.
    const bytes=new Uint8Array(0x169000)
    bytes.set(Buffer.from(manifest[target].loader,'hex'),0x21824)
    bytes.set(Buffer.from('202612250101'),0x218d0)
    const sum=bytes.reduce((a,b)=>a+b,0).toString(16).padStart(8,'0').toUpperCase()
    const name='JH_5408202612250101_'+sum+'.bin'
    const entries={[name]:bytes,'HACK.BIN':moduleFor(target),'HACKMERA.DAT':new Uint8Array(8864)}
    assert.equal((await check(name,bytes)).type,'install')
    const result=await zip(entries)
    assert.match(result.text,new RegExp('Hackmera installer · '+target))
    assert.ok(!result.caution)
    assert.match((await zip({...entries,'HACK.BIN':moduleFor(target==='v008'?'v012':'v008')})).text,/disagree/)
    bytes[80]=2
    assert.match((await check(name,bytes)).text,/disagree/)
  }
})

if(process.env.REPAIR_LAB)test('Lab only – inspect the actual installer, restore and stock header formats in memory',async()=>{
  const lab='.research/repos/'
  for(const target of targets){
    const folder=lab+readdirSync(lab).find(repo=>repo.startsWith('charmera-firmware-'+target))+'/'
    const base=read(folder+readdirSync(folder).find(name=>name.endsWith('.bin')))
    const result=await pack({target,base,manifest,module:moduleFor(target),settings:defaultSettings(),films:[]})
    for(const kind of ['install','restore']){
      const record=await zip(result[kind])
      assert.ok(!record.caution,record.text)
      assert.match(record.text,new RegExp((kind==='restore'?'Kodak restore':'Hackmera installer')+' · '+target))
    }
    const offset=target==='v008'?0x107510:0x107538
    const length=target==='v008'?1424:624
    const b=Buffer.from(base.subarray(offset,offset+length))
    b.writeUInt16BE(1080,7);b.writeUInt16BE(1440,9);b[13]=34
    for(const start of target==='v008'?[45,114]:[39,108]){
      for(let i=start;i<start+64;i++)b[i]=Math.max(1,Math.floor((b[i]*40+50)/100))
    }
    if(target==='v008'){
      b.write('CBB3'.padEnd(15),0x32c)
      b.write('20150615',0x34c)
      b.write('2025:11:19 12:45:00',0x36c)
    }
    const resultPhoto=await checkPhoto(file('PICT0001.jpg',Buffer.concat([b,Buffer.alloc(10)])))
    assert.equal(resultPhoto.header,length)
  }
})
