// Test the downloadable Python program and real browser networking using a
// synthetic drive, the production content policy and a fresh session per test.
import {chromium,firefox} from 'playwright'
import {preview} from 'vite'
import {readFile,mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {decodeConfig} from '../web/card.js'
import {encodeConfig,defaultSettings} from '../web/model.js'
import {exercised} from './fixtures.mjs'
import {syntheticDNG} from './dng.mjs'
const headers=JSON.parse(await readFile('vercel.json')).headers[0].headers
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0,headers:Object.fromEntries(headers.map(({key,value})=>[key,value]))}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const jpeg=await readFile('web/public/sunset.jpg'),raw=syntheticDNG()
try{
 for(const [engine,target] of [[firefox,'v008'],[chromium,'v012']]){
  const browser=await engine.launch()
  const card=await mkdtemp(join(tmpdir(),'hackmera-connect-'))
  const path=name=>join(card,name)
  const write=(name,data)=>writeFile(path(name),data)
  const get=async()=>decodeConfig(new Uint8Array(await readFile(path('HACKMERA.DAT'))))
  const conn=spawn('python3',['tests/mock-connect.py',card,base],{stdio:['ignore','pipe','inherit']})
  try{
   const [key]=await once(conn.stdout,'data')
   const [port,token]=key.toString().trim().split('.')
   const host='http://127.0.0.1:'+port
   const cfg=encodeConfig(exercised(),{...defaultSettings(),target})
   const name='Hackmera '+target+' B2'
   for(const dir of ['DCIM','RAW','HMETA'])await mkdir(path(dir))
   for(const [file,data] of Object.entries({
    'HACKLOG.TXT':'Hackmera 0.2.3-dev '+target+' at 00120000\r\nReady. Films 4. RAW support 1. Startup 0.',
    'HACKMERA.DAT':cfg,'HACK.BIN':Buffer.alloc(65536),
    'DCIM/PICT0002.jpg':jpeg,'DCIM/MOV0001.AVI':'dummy','RAW/PICT0002.DNG':raw,
    'secret':'must not be accessible','present':name
   }))await write(file,data)
   await symlink(path('secret'),path('DCIM/PICT0003.jpg'))
   const opts={Origin:base,'X-Hackmera':token}
   const status=async()=>await (await fetch(host+'/status',{headers:opts})).json()
   opts['X-Card']=(await status()).id
   const files=async()=>await (await fetch(host+'/files',{headers:opts})).json()
   const first=await files()
   assert.ok(first.writable)
   assert.ok(!JSON.stringify(first).includes('secret'))
   assert.ok(!JSON.stringify(first).includes('PICT0003'))
   for(const [url,extra] of [['/status',{Origin:'https://example.com'}],['/status',{'X-Hackmera':'oops'}],['/files',{'X-Card':'stale'}],['/read/secret?4',{}],['/read/DCIM/PICT0003.jpg?4',{}]]){
    assert.ok(!(await fetch(host+url,{headers:{...opts,...extra}})).ok)
   }
   const send=async(set,revision=first.revision)=>fetch(host+'/sync',{method:'POST',headers:{...opts,'Content-Type':'application/json'},
    body:JSON.stringify({target,revision,files:{'HACKMERA.DAT':Buffer.from(cfg).toString('base64'),...set}})})
   for(const bad of [{'HACK.BIN':'AAAA'},{'HACKMERA.DAT':'AAAA'},{'JH_bad.bin':'AAAA'},{'HMINTRO.DAT':'AAAA'},{'../else':'AAAA'}])
    assert.ok(!(await send(bad)).ok)
   assert.ok(!(await send({},'stale')).ok)
   await write('JH_TEST.BIN','pending')
   assert.ok(!(await send({})).ok)
   await rm(path('JH_TEST.BIN'))
   await write('present','USB-MSDC DISK A')
   assert.ok(!(await files()).writable)
   assert.ok(!(await send({})).ok)
   await write('present',name.replace(target,target==='v008'?'v012':'v008'))
   assert.ok(!(await files()).writable)
   await rm(path('present'))
   assert.ok(!(await send({})).ok)
   const p=await browser.newPage()
   p.setDefaultTimeout(9500)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('request',req=>{
    if(req.url().includes(token)||(!req.url().startsWith(host+'/')&&req.headers()['x-hackmera']))errors.push('session secret exposed')
    if(![base+'/',host+'/','blob:'].some(origin=>req.url().startsWith(origin)))errors.push('unexpected network request')
   })
   const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
   await p.goto(base+'/#connect='+port+'.'+token,{waitUntil:'networkidle'})
   await p.waitForSelector('#usb-status:has-text("ready")')
   assert.ok(!p.url().includes(token))
   await write('present',name)
   await p.waitForSelector('#grid canvas')
   assert.match(await text('#card-strip'),/1 photos1 RAW1 videos.*2\/3 bars at USB connectionUSB sync/)
   await click('#grid .tile')
   await p.waitForSelector('#lightbox .frame canvas')
   const [original]=await Promise.all([p.waitForEvent('download'),click('#lightbox button:has-text("Download original")')])
   assert.deepEqual(await readFile(await original.path()),jpeg)
   await p.keyboard.press('Escape')
   await click('#raw-tab')
   await click('#grid .tile')
   await p.waitForSelector('#lightbox .frame canvas')
   assert.equal(await text('.metadata h2'),'PINE 400')
   await p.keyboard.press('Escape')
   await click('nav a[href="#films"]')
   await click('#source');await click('#modal button:has-text("Latest RAW")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.match(await text('#photo-name'),/\.DNG$/)
   await click('nav a[href="#camera"]')
   await p.selectOption('#start',{index:2})
   await rm(path('present'))
   await p.waitForSelector('#card-strip',{state:'hidden'})
   await write('HACKMERA.DAT',encodeConfig(exercised(),{...defaultSettings(),target,flash:2}))
   await write('present',name)
   await p.waitForSelector('#card-strip:visible')
   assert.equal(await p.inputValue('#start'),'Video')
   assert.equal(await p.inputValue('#flash'),'Off')
   const [frames]=await Promise.all([p.waitForEvent('filechooser'),click('#animation')])
   await frames.setFiles(['a.jpg','b.jpg'].map(name=>({name,mimeType:'image/jpeg',buffer:jpeg})))
   await p.waitForSelector('#frame-info:has-text("2 frames")')
   await click('#send')
   await click('#modal button:has-text("Write and verify")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.equal((await get()).settings.start,2)
   assert.equal((await get()).settings.flash,2)
   assert.equal((await get()).settings.animation,true)
   assert.equal((await readFile(path('HMINTRO.DAT'))).length,51212)
   assert.equal((await get()).films.length,5)
   assert.deepEqual(await readFile(path('HACK.BIN')),await readFile('dist/kit/'+target+'.arm'))
   await click('#manage-card')
   await click('[aria-label="Remove PINE 400"]')
   await click('button:has-text("Apply removals")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.equal((await get()).films.length,4)
   assert.equal((await get()).settings.start,2)
   assert.deepEqual(await readFile(path('RAW/PICT0002.DNG')),raw)
   assert.deepEqual(await readFile(path('DCIM/PICT0002.jpg')),jpeg)
   await click('#connect');await click('#modal button:has-text("Disconnect")')
   await p.waitForSelector('#card-strip',{state:'hidden'})
   // A stock camera is read-only and the install steps survive a normal eject.
   await write('present','USB-MSDC DISK A')
   for(const name of ['HACK.BIN','HACKLOG.TXT','HACKMERA.DAT'])await rm(path(name))
   await p.goto('about:blank')
   await p.goto(base+'/#connect='+port+'.'+token)
   await p.waitForSelector('#step-1:visible')
   assert.match(await text('#card-strip'),/Read only/)
   await click('#manual-sensor')
   await click('#modal button:has-text("SP140A")')
   await click('#next-family')
   await p.waitForSelector('#step-2:visible')
   await rm(path('present'))
   await p.waitForSelector('#card-strip',{state:'hidden'})
   assert.ok(await p.isVisible('#step-2'))
   assert.deepEqual(errors,[])
   console.log('PASS',engine.name(),target,'USB detection, replug with edits, gallery, RAW, download, sync, removal, write restrictions')
  }finally{conn.kill();await browser.close();await rm(card,{recursive:true,force:true})}
 }
}finally{await service.close()}
