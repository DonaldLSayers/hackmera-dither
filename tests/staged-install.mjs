// Simulate both a remembered drive and restarting a tab after extracting
// the ZIP. The installer may read the directory, but never ask to write.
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
  assert.equal(await page.textContent('#step-count'),'Step 5 of 7')
  assert.equal(await page.textContent('#stage-label'),'Download installer ZIP')
 }
 await page.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{configurable:true,value:{platform:'macOS'}}))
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
 assert.ok(await page.isDisabled('#verify-stage'))
 const [zip]=await Promise.all([page.waitForEvent('download'),click('#stage')])
 const files=unzipSync(await readFile(await zip.path()))
 assert.deepEqual(await page.evaluate(()=>modes),['read'])
 assert.deepEqual(await page.evaluate(async()=>{
  const names=[]
  for await(const n of (await navigator.storage.getDirectory()).keys())names.push(n)
  return names.sort()
 }),['DCIM','SPIDCIM'])
 assert.equal(await page.textContent('#update-name'),'')
 await mkdir(join(root,'DCIM'))
 await writeFile(join(root,'DCIM/PICT0001.jpg'),sample)
 for(const [name,data] of Object.entries(files))await writeFile(join(root,name),data)
 // Reopen with only the files on the copied card. Require all safety
 // checks again, without a second installer download.
 await page.reload({waitUntil:'networkidle'})
 await page.evaluate(()=>Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}}))
 await pick('#choose-card',root)
 await page.waitForSelector('#connection-status:has-text("unfinished")')
 assert.ok(await page.isDisabled('#verify-stage'))
 await prepare()
 assert.ok(await page.isEnabled('#verify-stage'))
 await pick('#verify-stage',root)
 await page.waitForSelector('#update-name:visible')
 assert.match(await page.textContent('#update-name'),/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
 await click('#renamed')
 assert.ok(await page.isEnabled('#finish-card'))
 await pick('#check-jpeg','web/public/sunset.jpg')
 await page.waitForSelector('#family.caution:has-text("sunset.jpg")')
 assert.equal(await page.textContent('#update-name'),'')
 assert.equal(await page.textContent('#step-count'),'Step 2 of 7')
 assert.ok(await page.isDisabled('#verify-stage')&&await page.isDisabled('#finish-card'))
 console.log('PASS read-only drive connection, no installer writes, resumed ZIP, new camera identification resets activation')
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
