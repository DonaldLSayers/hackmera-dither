import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {defaultSettings,encodeConfig,starters} from '../web/model.js'
import {cameraFixture} from './camera-fixture.mjs'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
const manifest=JSON.parse(await readFile('web/public/kit/manifest.json'))
try{
 for(const ref of Object.values(references)){
  const {target,sensor}=ref
  const p=await browser.newPage({viewport:{width:1250,height:840}})
  p.setDefaultTimeout(10500)
  const {put,file,names,archives}=await cameraFixture(p)
  const click=s=>p.locator(s).click(),wait=s=>p.waitForSelector(s)
  const errors=[]
  const firmware=await readFile(join('.research/repos',ref.repo,ref.file))
  const url='https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file
  const name=target==='v008'?'JH_5408202505201029_0852C329.bin':'JH_5408202505201029_0852E193.bin'
  const module=await readFile('web/public/kit/'+target+'.arm')
  const older=target==='v012'
  const original=older?execFileSync('git',['show','ad4ea7a:web/public/kit/'+target+'.arm']):module
  const data={'HACK.BIN':original,'HACKMERA.DAT':encodeConfig(starters(),{...defaultSettings(),target}),
   'HACKLOG.TXT':'Hackmera '+(older?'0.2.3-dev':manifest[target].version)+' '+target+' at 00120000\r\nReady. Films 1.',
   'DCIM/PICT0001.jpg':await readFile('web/public/sunset.jpg'),'RAW/PICT0001.DNG':'negative',
   'HMETA/PICT0001.HMR':'record','VIDEO/VID0001.AVI':'movie','SPIDCIM/PICT0002.JPG':'copied','HMST0.DAT':'prefs'}
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:')&&req.url()!==url))errors.push(req.url())
  })
  p.on('download',()=>errors.push('Unexpected download'))
  p.on('filechooser',()=>errors.push('Unexpected file selection'))
  if(!process.env.LIVE_REFERENCE)await p.route(url,r=>r.fulfill({body:firmware,headers:{'access-control-allow-origin':'*'}}))
  const snapshot=async stage=>{
   for(const width of [320,390,1250]){
    await p.setViewportSize({width,height:840})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),stage+' exceeds '+width)
    if(process.env.SCREENSHOTS&&!older)await p.screenshot({path:'build/restore-direct-'+stage+width+'.png',fullPage:true})
   }
  }
  try{
   await p.goto(base+'/#restore',{waitUntil:'networkidle',timeout:30000})
   for(const [path,bytes] of Object.entries(data))await put(path,bytes)
   await put('personal.txt','untouched')
   await click('#restore-link')
   await click('#modal button:has-text("Choose camera drive")')
   await wait('#restore-family:has-text("'+sensor+'")')
   assert.ok(p.url().endsWith('#restore'))
   await p.reload({waitUntil:'networkidle',timeout:30000})
   await wait('#restore-direct')
   assert.ok(await p.isDisabled('#restore-direct'))
   const steps=p.locator('#restore-steps>li:visible')
   assert.equal(await steps.count(),6)
   assert.ok(await steps.evaluateAll(items=>items.every((item,i)=>!i||item.offsetTop>items[i-1].offsetTop)))
   assert.ok(!(await names()).includes(name))
   assert.deepEqual(await archives(),[])
   await click('#restore-change')
   assert.ok(await p.isVisible('#restore-jpeg'))
   await click('#restore-change')
   if(!older){
    // Restore must also ignore any folder previously set up for updates.
    await click('nav a[href="#install"]')
    await click('#device-care button:has-text("Choose backup folder")')
    await wait('#device-care:has-text("Backup folder saved")')
    await click('nav a[href="#restore"]')
    await wait('#restore-direct')
   }
   assert.doesNotMatch(await p.textContent('#page-restore'),/back ?up|I already have a Kodak file/i)
   assert.equal(await p.textContent('#restore-direct'),'Copy Kodak software to camera')
   await p.evaluate(()=>{
    window.extraPickers=0
    window.showDirectoryPicker=async()=>{extraPickers++;throw Error('Unexpected folder selection')}
    window.fullDisk=true
   })
   await click('#restore-confirm')
   await click('#restore-ready')
   await click('#restore-zip')
   assert.ok(await p.isVisible('#restore-download'))
   assert.ok(await p.isHidden('#restore-direct'))
   assert.ok(await p.isChecked('#restore-ready'))
   assert.ok(await p.isEnabled('#restore-download'))
   await click('#restore-auto')
   assert.doesNotMatch(await p.textContent('#page-restore'),/\beject|safe removal/i)
   assert.ok(await p.isHidden('#restore-unplug'))
   await snapshot('ready')
   if(!older){
    // Swap the card after the first drive check. A valid download never
    // authorises a write to a different camera.
    const identity=await file('HMLINK.ID')
    await p.evaluate(()=>{
     const get=FileSystemDirectoryHandle.prototype.getDirectoryHandle
     FileSystemDirectoryHandle.prototype.getDirectoryHandle=async function(name,opts){
      if(this.name==='camera'&&name==='DCIM'){
       FileSystemDirectoryHandle.prototype.getDirectoryHandle=get
       await put('HMLINK.ID',btoa('another card'))
      }
      return get.call(this,name,opts)
     }
    })
    await click('#restore-direct')
    await wait('#restore-status:has-text("card changed")')
    assert.ok(!(await names()).includes(name))
    assert.deepEqual(await file('HACK.BIN'),original)
    await wait('#restore-switch')
    await click('#restore-switch')
    assert.ok(await p.isEnabled('#restore-download'))
    await click('#restore-auto')
    await put('HMLINK.ID',identity)
    await put('JH_old.bin','unrelated')
    await click('#restore-direct')
    await wait('#restore-status:has-text("Move other update")')
    assert.equal(String(await file('JH_old.bin')),'unrelated')
    assert.ok(!(await names()).includes(name))
    await p.evaluate(async()=>{await (await disk()).removeEntry('JH_old.bin')})
   }
   // An interrupted write should only remove the failed restore file.
   await p.evaluate(()=>{
    const writable=FileSystemFileHandle.prototype.createWritable
    FileSystemFileHandle.prototype.createWritable=async function(opts){
     if(this.name.startsWith('JH_')){
      FileSystemFileHandle.prototype.createWritable=writable
      throw Error('Card full')
     }
     return writable.call(this,opts)
    }
   })
   await click('#restore-direct')
   await wait('#restore-status:has-text("was removed")')
   assert.ok(await p.isHidden('#restore-unplug'))
   assert.ok(await p.isDisabled('#restore-restarted'))
   assert.ok(!(await names()).includes(name))
   assert.ok(original.equals(await file('HACK.BIN')),'A failed restore must preserve the previous camera software')
   assert.deepEqual(await archives(),[])
   await click('#restore-direct')
   await p.waitForSelector('#restore-saved:has-text("Both files were verified")',{timeout:35000})
   assert.ok(await p.isVisible('#restore-start[aria-current="step"]'))
   assert.ok(await p.isHidden('#card-strip'))
   assert.ok(await p.isHidden('#restore-verify'))
   assert.ok(await p.isHidden('#restore-download'))
   assert.equal(await p.textContent('#restore-name'),name)
   await snapshot('copied')
   assert.ok(await p.isEnabled('#restore-restarted'))
   assert.ok(await p.isVisible('#restore-unplug'))
   assert.ok(await p.isHidden('#restore-reader'))
   assert.match(await p.innerText('#restore-unplug'),/finishes writing both files, unplug USB-C/)
   assert.doesNotMatch(await p.innerText('#page-restore'),/\beject|safe removal/i)
   assert.equal(await p.locator('#restore-start input').count(),1)
   assert.equal(await p.evaluate(()=>extraPickers),0)
   assert.deepEqual(await archives(),[])
   for(const [path,d] of Object.entries(data)){
    assert.deepEqual(await file(path),path==='HACK.BIN'?module:Buffer.from(d),path+' on camera')
   }
   assert.deepEqual((await names()).filter(n=>/^JH_|HMXFER/i.test(n)),[name])
   assert.equal(String(await file('personal.txt')),'untouched')
   const actual=await p.evaluate(async name=>{
    const f=await (await (await disk()).getFileHandle(name)).getFile()
    return [f.size,...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))]
   },name)
   assert.deepEqual(actual,[0x169000,...new Uint8Array(await crypto.subtle.digest('SHA-256',firmware.subarray(0,0x169000)))])
   if(older){
    await p.reload({waitUntil:'networkidle',timeout:30000})
    await wait('#restore-start[aria-current="step"]')
    assert.ok(await p.isHidden('#restore-direct'))
    assert.ok(await p.isHidden('#card-strip'))
    assert.ok(await p.isHidden('#restore-downloads'))
    assert.equal(await p.textContent('#restore-name'),name)
   }
   assert.deepEqual(await archives(),[])
   await wait('#restore-unplug')
   assert.ok(await p.isEnabled('#restore-restarted'))
   await click('#restore-restarted')
   await wait('#restore-finish[aria-current="step"]')
   assert.ok(await p.isHidden('#restore-last-files'))
   assert.ok(await p.isDisabled('#restore-final-remove'))
   await click('#restore-done')
   await wait('#restore-last[aria-current="step"]')
   assert.deepEqual(await p.locator('#restore-last-files code').allTextContents(),[name,'HACK.BIN'])
   await snapshot('cleanup')
   if(older){
    await p.reload({waitUntil:'networkidle',timeout:30000})
    await wait('#restore-last[aria-current="step"]')
    const identity=await file('HMLINK.ID')
    await put('HMLINK.ID','another card')
    await click('#restore-final-remove')
    await wait('#restore-result:has-text("same card")')
    assert.ok((await names()).includes(name))
    assert.deepEqual(await file('HACK.BIN'),module)
    await put('HMLINK.ID',identity)
   }
   await click('#restore-final-remove')
   await wait('#restore-result.success')
   assert.equal(await p.locator('#restore-steps>li.complete').count(),6)
   if(!older)assert.equal(await p.evaluate(()=>extraPickers),0)
   assert.equal(await p.evaluate(()=>sessionStorage.getItem('hackmera.restore-steps')),null)
   assert.ok(!(await names()).includes(name))
   assert.ok(!(await names()).includes('HACK.BIN'))
   for(const [path,d] of Object.entries(data))if(path!=='HACK.BIN')assert.deepEqual(await file(path),Buffer.from(d),path)
   // Read the same drive the way a fresh installation would. Old settings
   // and the pre-restore boot log alone must not block a new installation.
   await p.evaluate(()=>{window.showDirectoryPicker=()=>disk()})
   await click('nav a[href="#install"]')
   await click('#choose-card')
   await wait('#card-strip')
   assert.ok(p.url().endsWith('#install'))
   assert.ok(await p.isHidden('#open-restore'))
   assert.ok(await p.isVisible('#install-guide'))
   await click('#manual-sensor')
   await click('#modal button:has-text("'+sensor+'")')
   assert.ok(await p.isEnabled('#get-reference'))
   // A separate session can also clean up a previously completed restore.
   await put('HACK.BIN',module)
   await put(name,firmware.subarray(0,0x169000))
   // With a successful physical restore the pair remains on the drive.
   // Require confirmation and reject changed module bytes before cleanup.
   await click('nav a[href="#restore"]')
   await p.reload({waitUntil:'networkidle',timeout:30000})
   await click('#restore-link')
   await click('#modal button:has-text("Choose camera drive")')
   await wait('#restore-cleanup')
   assert.ok(await p.isDisabled('#restore-remove-pair'))
   assert.ok(await p.isHidden('#restore-remove-empty'))
   await click('#restore-stock-confirm')
   await put('HACK.BIN',Buffer.alloc(65536))
   await click('#restore-remove-pair')
   await wait('#restore-repair-status:has-text("HACK.BIN does not match")')
   assert.ok((await names()).includes(name))
   await put('HACK.BIN',module)
   await click('#restore-remove-pair')
   await wait('#restore-repair-status:has-text("Both restore files removed")')
   assert.ok(!(await names()).includes(name))
   assert.ok(!(await names()).includes('HACK.BIN'))
   assert.deepEqual(await file('HACKMERA.DAT'),Buffer.from(data['HACKMERA.DAT']))
   assert.deepEqual(await file('DCIM/PICT0001.jpg'),data['DCIM/PICT0001.jpg'])
   await put('HACK.BIN',module)
   // Reproduce the zero-length directory entry surviving an interrupted
   // USB write, including a card where the other files were already removed.
   if(!older)await p.evaluate(async()=>{
    for(const n of ['HACK.BIN','HACKLOG.TXT','HMLINK.ID','HACKMERA.DAT'])await (await disk()).removeEntry(n)
   })
   await put(name,'')
   await p.reload({waitUntil:'networkidle',timeout:30000})
   await click('#restore-link')
   await click('#modal button:has-text("Choose camera drive")')
   await wait('#restore-issue:has-text("0 bytes")')
   assert.equal(await p.textContent('#restore-existing'),name)
   await snapshot('interrupted')
   assert.ok(await p.isHidden('#restore-direct'))
   await put(name,'has data')
   await click('#restore-remove-empty')
   await wait('#restore-repair-status:has-text("Nothing was removed")')
   assert.equal(String(await file(name)),'has data')
   await put(name,'')
   await click('#restore-remove-empty')
   await wait('#restore-repair-status:has-text("Empty file removed")')
   assert.ok(!(await names()).includes(name))
   assert.equal(String(await file('personal.txt')),'untouched')
   assert.deepEqual(await file('DCIM/PICT0001.jpg'),data['DCIM/PICT0001.jpg'])
   assert.deepEqual(errors,[])
   console.log('PASS',target,'linked restore, card swap guard, unplug after verified transfer, unchanged media, cleanup and ZIP fallback')
  }catch(error){
   console.error(errors,await p.textContent('#restore-status'),await p.textContent('#toast'))
   throw error
  }finally{await p.close()}
 }
}finally{await browser.close();await service.close()}
