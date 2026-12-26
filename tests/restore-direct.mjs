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
   'HACKLOG.TXT':'Hackmera '+(older?'0.2.3':'0.2.4')+'-dev '+target+' at 00120000\r\nReady. Films 1.',
   'DCIM/PICT0001.jpg':await readFile('web/public/sunset.jpg'),'RAW/PICT0001.DNG':'negative',
   'HMETA/PICT0001.HMR':'record','VIDEO/VID0001.AVI':'movie','SPIDCIM/PICT0002.JPG':'copied','HMST0.DAT':'prefs'}
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:')&&req.url()!==url))errors.push(req.url())
  })
  p.on('download',()=>errors.push('Unexpected download'))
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
   assert.equal(await steps.count(),5)
   assert.ok(await steps.evaluateAll(items=>items.every((item,i)=>!i||item.offsetTop>items[i-1].offsetTop)))
   assert.ok(!(await names()).includes(name))
   assert.deepEqual(await archives(),[])
   await click('#restore-change')
   assert.ok(await p.isVisible('#restore-jpeg'))
   await click('#restore-change')
   if(!older){
    // Use the backup location already configured in Overview on this camera.
    await click('nav a[href="#install"]')
    await click('#device-care button:has-text("Choose backup folder")')
    await wait('#device-care:has-text("Backup folder saved")')
    await click('nav a[href="#restore"]')
    await wait('#restore-destination:has-text("backups")')
   }
   await click('#restore-confirm')
   await click('#restore-ready')
   await click('#restore-zip')
   assert.ok(await p.isVisible('#restore-download'))
   assert.ok(await p.isHidden('#restore-direct'))
   assert.ok(!await p.isChecked('#restore-ready'))
   await click('#restore-auto')
   await click('#restore-ready')
   await snapshot('ready')
   if(!older){
    await p.evaluate(()=>window.nested=true)
    await click('#restore-folder')
    await wait('#toast:has-text("separate backup folder")')
    await p.evaluate(()=>{window.nested=false;window.fullDisk=true})
    await click('#restore-direct')
    await wait('#restore-status:has-text("Backup destination full")')
    await wait('#restore-switch')
    assert.ok(!(await names()).includes(name))
    assert.deepEqual(await file('HACK.BIN'),original)
    // Switch the identity at the last backup write. An intact backup
    // must not authorise writing the software to a newly attached card.
    const identity=await file('HMLINK.ID')
    await p.evaluate(()=>{
     window.fullDisk=false
     const writable=FileSystemFileHandle.prototype.createWritable
     FileSystemFileHandle.prototype.createWritable=async function(opts){
      if(this.name==='backup.json'){
       FileSystemFileHandle.prototype.createWritable=writable
       await put('HMLINK.ID',btoa('another card'))
      }
      return writable.call(this,opts)
     }
    })
    await click('#restore-direct')
    await wait('#restore-status:has-text("card changed")')
    assert.ok(!(await names()).includes(name))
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
   assert.ok(!(await names()).includes(name))
   assert.ok(original.equals(await file('HACK.BIN')),'A failed restore must preserve the previous camera software')
   const before=await archives()
   await click('#restore-direct')
   await p.waitForSelector('#restore-saved:has-text("Backup verified")',{timeout:35000})
   assert.ok(await p.isVisible('#restore-start[aria-current="step"]'))
   assert.ok(await p.isHidden('#card-strip'))
   assert.ok(await p.isHidden('#restore-verify'))
   assert.ok(await p.isHidden('#restore-download'))
   assert.equal(await p.textContent('#restore-name'),name)
   await snapshot('copied')
   assert.ok(await p.isDisabled('#restore-restarted'))
   await click('#restore-ejected')
   await wait('#restore-mounted:has-text("still available")')
   assert.ok(!await p.isChecked('#restore-ejected'))
   assert.ok(await p.isDisabled('#restore-restarted'))
   assert.ok(await p.isHidden('#restore-unplug'))
   const created=(await archives()).filter(n=>!before.includes(n))
   assert.equal(created.length,1)
   const saved=async path=>Buffer.from(await p.evaluate(async([backup,path])=>read(await (await destination()).getDirectoryHandle(backup),path),[created[0],path]))
   const receipt=JSON.parse(await saved('backup.json'))
   assert.equal(receipt.target,target)
   for(const [path,d] of Object.entries(data)){
    assert.deepEqual(await saved(path),Buffer.from(d),path+' backup')
    assert.deepEqual(await file(path),path==='HACK.BIN'?module:Buffer.from(d),path+' on camera')
   }
   assert.deepEqual((await names()).filter(n=>/^JH_|HMXFER/i.test(n)),[name])
   assert.equal(String(await file('personal.txt')),'untouched')
   const actual=await p.evaluate(async name=>{
    const f=await (await (await disk()).getFileHandle(name)).getFile()
    return [f.size,...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))]
   },name)
   assert.deepEqual(actual,[0x169000,...new Uint8Array(await crypto.subtle.digest('SHA-256',firmware.subarray(0,0x169000)))])
   await p.reload({waitUntil:'networkidle',timeout:30000})
   await wait('#restore-start[aria-current="step"]')
   assert.ok(await p.isHidden('#restore-direct'))
   assert.ok(await p.isHidden('#card-strip'))
   assert.ok(await p.isHidden('#restore-downloads'))
   assert.equal(await p.textContent('#restore-name'),name)
   assert.deepEqual(await archives(),[...before,...created].sort())
   await click('#restore-ejected')
   await wait('#restore-unplug')
   await click('#restore-restarted')
   await wait('#restore-finish[aria-current="step"]')
   await click('#restore-done')
   assert.equal(await p.locator('#restore-steps>li.complete').count(),5)
   // With a successful physical restore the pair remains on the drive.
   // Require confirmation and reject changed module bytes before cleanup.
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
   console.log('PASS',target,'linked direct restore, consent, backup, module and Kodak image verified, ejection guide, manual alternative')
  }catch(error){
   console.error(errors,await p.textContent('#restore-status'),await p.textContent('#toast'))
   throw error
  }finally{await p.close()}
 }
}finally{await browser.close();await service.close()}
