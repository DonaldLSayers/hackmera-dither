// Notify about a new release while already connected. The camera drive
// lives in a disposable Chromium profile. Only an explicit install may write.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {preview} from 'vite'
import {cameraFixture} from './camera-fixture.mjs'
import {defaultSettings,encodeConfig} from '../web/model.js'
import {hash} from '../web/kit.js'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
try{
 const p=await browser.newPage()
 const {put,file,archives}=await cameraFixture(p)
 const click=s=>p.locator(s).click(),wait=s=>p.waitForSelector(s)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('download',()=>errors.push('Unexpected download'))
 const old=execFileSync('git',['show','db1ab7d:web/public/kit/v008.arm'])
 const next=await readFile('web/public/kit/v008.arm')
 const release=JSON.parse(await readFile('web/public/kit/manifest.json'))
 const previous={...release.v008,version:'0.2.4-dev',sha256:await hash(old)}
 let available=false,requests=0
 await p.route(base+'/kit/manifest.json',r=>r.fulfill({json:available?release:{v008:previous}}))
 await p.route(base+'/kit/v008.arm',r=>r.fulfill({body:++requests===1?Buffer.alloc(65536):next}))
 await p.goto(base+'/#install',{waitUntil:'networkidle'})
 await p.evaluate(async()=>{await (await disk()).getDirectoryHandle('DCIM',{create:true})})
 await put('HACK.BIN',old)
 await put('HACKMERA.DAT',encodeConfig([],{...defaultSettings(),target:'v008'}))
 await put('HACKLOG.TXT','Hackmera 0.2.4-dev v008 at 002e1698\r\nReady. Films 0. RAW support 1. Startup 0.')
 await click('#link-camera')
 await click('#modal button:has-text("Choose camera drive")')
 await wait('#device-care:has-text("Up to date")')
 await click('nav a[href="#camera"]')
 available=true
 await p.evaluate(()=>{
  const now=Date.now
  Date.now=()=>now()+16*60*1000
  document.dispatchEvent(new Event('visibilitychange'))
 })
 await wait('#card-strip button:has-text("Update available")')
 await wait('#toast:has-text("available")')
 assert.ok(await p.isVisible('#page-camera'))
 assert.equal(requests,0)
 await click('#card-strip button:has-text("Update available")')
 await click('#start-update')
 const install='#update-steps button:has-text("Install update")'
 await wait(install)
 assert.match(await p.innerText('#update-steps'),/No photos or videos/)
 assert.deepEqual(await file('HACK.BIN'),old)
 assert.equal(requests,0)
 assert.deepEqual(await archives(),[])
 await put('DCIM/PICT0002.JPG','new photo')
 await click(install)
 await wait('#update-steps output.caution:has-text("files changed")')
 assert.deepEqual(await file('HACK.BIN'),old)
 assert.equal(requests,0)
 await p.evaluate(async()=>{await (await (await disk()).getDirectoryHandle('DCIM')).removeEntry('PICT0002.JPG')})
 await click(install)
 await wait('#update-steps output.caution:has-text("failed verification")')
 assert.deepEqual(await file('HACK.BIN'),old)
 assert.equal(requests,1)
 // An incomplete write must restore the original module from memory. The
 // media ZIP contains no software and cannot be used for this recovery.
 await p.evaluate(()=>{
  const create=FileSystemFileHandle.prototype.createWritable
  FileSystemFileHandle.prototype.createWritable=async function(opts){
   const writer=await create.call(this,opts)
   if(this.name==='HACK.BIN'){
    FileSystemFileHandle.prototype.createWritable=create
    const write=writer.write.bind(writer)
    writer.write=bytes=>write(bytes.slice(0,128))
   }
   return writer
  }
 })
 await click(install)
 await wait('#update-steps output.caution:has-text("previous version is in place")')
 assert.equal(requests,2)
 assert.deepEqual(await file('HACK.BIN'),old)
 await click(install)
 await wait('#update-steps>li:nth-child(3)[aria-current="step"]')
 assert.equal(requests,3)
 assert.deepEqual(await file('HACK.BIN'),next)
 assert.deepEqual(await archives(),[])
 assert.deepEqual(errors,[])
 console.log('PASS idle release notification, no implicit download or write, empty card, new media, corrupt module, truncated write, manual retry')
}finally{await service.close();await browser.close()}
