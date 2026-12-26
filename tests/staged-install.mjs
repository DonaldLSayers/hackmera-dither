// Simulate both a remembered drive and restarting a tab after extracting
// the ZIP. Choosing Manual ZIP must never request write access.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {testDrive} from './browser-drive.mjs'
const reference=join('.research/repos',references.early.repo,references.early.file)
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const root=await mkdtemp(join(tmpdir(),'hackmera-resume-'))
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(9500)
 const click=s=>page.locator(s).click()
 const pick=async(s,path)=>{
  const [ch]=await Promise.all([page.waitForEvent('filechooser'),click(s)])
  await ch.setFiles(path)
 }
 async function prepare(){
  await click('#manual-sensor')
  await click('#modal button:has-text("SP140A")')
  await pick('#base',reference)
  await click('#confirm')
  assert.equal(await page.textContent('#step-count'),'Step 5 of 6')
  assert.ok(await page.isEnabled('#install-direct'))
  await click('#install-zip')
  assert.equal(await page.textContent('#stage-label'),'Download installer ZIP')
 }
 await page.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{configurable:true,value:{platform:sessionStorage.linux?'Linux':'macOS'}}))
 await page.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
 await page.evaluate(()=>{window.showDirectoryPicker=async()=>{throw new DOMException('Cancelled','AbortError')}})
 await click('#choose-card')
 await page.waitForSelector('#modal button:has-text("Choose camera folder")')
 await click('#modal button:has-text("Cancel")')
 const put=await testDrive(page)
 const sample=await readFile('web/public/sunset.jpg')
 await put('DCIM/PICT0001.jpg',sample)
 await put('SPIDCIM/PICT0001.jpg',sample)
 await page.evaluate(()=>{
  window.modes=[]
  const picker=window.showDirectoryPicker
  window.showDirectoryPicker=options=>{modes.push(options.mode);return picker(options)}
 })
 await click('#choose-card')
 await page.waitForSelector('#family:has-text("PICT0001.jpg")')
 assert.ok(await page.isDisabled('#get-reference'))
 await prepare()
 assert.match(await page.textContent('#install-backup strong'),/2 photos/)
 const [zip]=await Promise.all([page.waitForEvent('download'),click('#stage')])
 const files=unzipSync(await readFile(await zip.path()))
 assert.deepEqual(await page.evaluate(()=>modes),['read'])
 assert.deepEqual(await page.evaluate(async()=>{
  const names=[]
  for await(const n of (await navigator.storage.getDirectory()).keys())names.push(n)
  return names.sort()
 }),['DCIM','SPIDCIM'])
 const update=Object.keys(files).find(n=>n.startsWith('JH_'))
 assert.ok(update)
 assert.equal(await page.textContent('#step-count'),'Step 6 of 6')
 await pick('#check-jpeg','web/public/sunset.jpg')
 await page.waitForSelector('#family.caution:has-text("sunset.jpg")')
 assert.ok(!(await page.textContent('#drive-files')).includes(update))
 assert.equal(await page.textContent('#step-count'),'Step 2 of 6')
 assert.ok(await page.isDisabled('#stage'))
 // A later visit with a completed installation can refresh its existing
 // directory handle after cleanup. No cable change or new picker is needed.
 await put('HACK.BIN',files['HACK.BIN'])
 await put('HACKMERA.DAT',files['HACKMERA.DAT'])
 await put(update,files[update])
 await put('HACKLOG.TXT','Hackmera 0.2.3-dev v008 at 00120000\r\nReady. Films 1.')
 await click('#choose-card')
 await page.waitForSelector('#refresh-installed:visible')
 await page.evaluate(async name=>(await navigator.storage.getDirectory()).removeEntry(name),update)
 await click('#refresh-installed')
 await page.waitForSelector('#update-card:visible:enabled')
 assert.deepEqual(await page.evaluate(()=>modes),['read','read'])
 await mkdir(join(root,'DCIM'))
 await writeFile(join(root,'DCIM/PICT0001.jpg'),sample)
 for(const [name,data] of Object.entries(files))await writeFile(join(root,name),data)
 // Check cards from both generations of the installer before a successful boot.
 await page.evaluate(()=>{sessionStorage.linux=1})
 await page.reload({waitUntil:'networkidle'})
 await pick('#open-once',root)
 await page.waitForSelector('#connection-status:has-text("already an update")')
 assert.ok(await page.isVisible('#old-files')&&await page.isHidden('#installed'))
 await click('nav a[href="#films"]')
 await click('#sync')
 assert.match(await page.textContent('#modal'),/already an update/)
 assert.doesNotMatch(await page.textContent('#modal'),/completed installer|Refresh card/)
 await page.keyboard.press('Escape')
 await click('nav a[href="#install"]')
 await rm(join(root,update))
 await writeFile(join(root,'HMXFER.DAT'),files[update])
 await pick('#open-once',root)
 await page.waitForSelector('#connection-status:has-text("older installer")')
 assert.match(await page.textContent('#connection-status'),/new installer ZIP.*Restore/)
 assert.ok(await page.isVisible('#old-files')&&await page.isHidden('#installed'))
 assert.ok(await page.isDisabled('#stage'))
 console.log('PASS read-only connection, no installer writes, identification resets download, pending and legacy updates recognised')
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
