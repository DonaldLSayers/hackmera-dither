// Exercise the Linux file-input path without access to any real USB device.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {mkdtemp,mkdir,readFile,writeFile,rm,copyFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {decodeConfig} from '../web/card.js'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const root=await mkdtemp(join(tmpdir(),'hackmera-linux-'))
const browser=await chromium.launch()
try{
 const p=await browser.newPage()
 const errors=[]
 const write=(name,data)=>writeFile(join(root,name),data)
 const click=s=>p.locator(s).click()
 async function choose(s,path=root){
  const [ch]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
  await ch.setFiles(path)
 }
 async function zip(s){
  const [dl]=await Promise.all([p.waitForEvent('download'),click(s)])
  return unzipSync(await readFile(await dl.path()))
 }
 p.on('pageerror',e=>errors.push(e.message))
 p.on('request',req=>{
  if(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:'))errors.push('Unexpected request outside the app')
  if(req.method()!=='GET')errors.push('Unexpected outbound data')
 })
 await p.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}})
  window.attempts=0
  window.showDirectoryPicker=async()=>{attempts++;throw new DOMException('Cancelled','AbortError')}
 })
 await mkdir(join(root,'DCIM'))
 await copyFile('web/public/sunset.jpg',join(root,'DCIM/PICT0001.jpg'))
 for(const folder of ['RAW','HMETA','DCIM/100KODAK','VIDEO','notes'])await mkdir(join(root,folder))
 await write('DCIM/100KODAK/PICT0002.JPG','nested photo')
 await write('RAW/PICT0002.DNG','paired negative')
 await write('HMETA/PICT0002.HMR','simulation record')
 await write('VIDEO/VID0001.AVI','video')
 await write('notes/private.jpg','unrelated picture')
 await write('personal.txt','unrelated file')
 await p.goto(base+'/',{waitUntil:'networkidle'})
 p.setDefaultTimeout(9000)
 assert.match(await p.textContent('#access-info'),/Linux/)
 assert.equal(await p.locator('#other-access').count(),0)
 await choose('#choose-card')
 await p.waitForSelector('#step-1:visible')
 assert.match(await p.textContent('#card-strip'),/Read only/)
 assert.ok(await p.isHidden('#builtins'))
 await click('nav a[href="#films"]')
 await click('#sync')
 assert.equal(await p.textContent('#modal-title'),'Install Hackmera first')
 assert.ok(await p.isHidden('#modal button:has-text("Download card files")'))
 await click('#modal a[href="#install"]')
 await p.waitForSelector('#step-1:visible')
 await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await click('#next-family')
 await choose('#base',join('.research/repos',references.early.repo,references.early.file))
 await click('#next-base')
 assert.ok(await p.isDisabled('#stage'))
 assert.match(await p.textContent('#install-backup strong'),/2 photos · 1 RAW · 1 video/)
 let folders=0
 const countFolders=()=>folders++
 p.on('filechooser',countFolders)
 const backup=await zip('#install-backup button')
 assert.equal(folders,0)
 p.off('filechooser',countFolders)
 assert.deepEqual(Object.keys(backup).sort(),['DCIM/100KODAK/PICT0002.JPG','DCIM/PICT0001.jpg','HMETA/PICT0002.HMR','RAW/PICT0002.DNG','VIDEO/VID0001.AVI'])
 for(const [name,b] of Object.entries(backup))assert.deepEqual(Buffer.from(b),await readFile(join(root,name)))
 assert.ok(await p.isDisabled('#stage'))
 assert.ok(!await p.isChecked('#confirm'))
 await click('#confirm')
 if(process.env.SCREENSHOTS)await p.screenshot({path:'build/ux-linux-transfer.png',fullPage:true})
 assert.equal(await p.textContent('#stage-label'),'Download installer ZIP')
 assert.equal(await p.evaluate(()=>attempts),0)
 await click('#reader-guide summary')
 assert.equal(await p.textContent('#switch-transfer'),'Copy installer to camera')
 await click('#switch-transfer')
 await p.waitForSelector('#transfer-status:has-text("No files were written")')
 const files=await zip('#stage')
 await click('#file-guide summary')
 assert.deepEqual(await p.locator('#drive-files code').allTextContents(),['DCIM',...Object.keys(files)])
 if(process.env.SCREENSHOTS)await p.screenshot({path:'build/ux-linux-check.png',fullPage:true})
 await click('#file-guide summary')
 assert.deepEqual(Object.keys(files).sort(),['HACK.BIN','HACKMERA.DAT','HMXFER.DAT'])
 for(const [name,b] of Object.entries(files))await write(name,b)
 await write('HMXFER.DAT',files['HMXFER.DAT'].subarray(0,40))
 await choose('#verify-stage')
 await p.waitForSelector('#transfer-status:has-text("Copy mismatch")')
 assert.ok(await p.isHidden('#step-4'))
 await write('HMXFER.DAT',files['HMXFER.DAT'])
 await choose('#verify-stage')
 await p.waitForSelector('#step-4:visible')
 assert.match(await p.textContent('#update-name'),/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
 await rm(join(root,'HMXFER.DAT'))
 await write('HACKLOG.TXT','Hackmera 0.2.2-dev v008 at 00120000\r\nReady. Films 1.')
 await choose('#finish-card')
 await p.waitForSelector('#step-5:visible')
 await click('nav a[href="#films"]')
 await click('#builtins summary')
 await click('#stock label:nth-child(2) input')
 await click('#sync')
 assert.equal(await p.textContent('.sync-list label:first-child small'),'Keep')
 await click('.sync-list label:first-child input')
 assert.equal(await p.textContent('.sync-list label:first-child small'),'Remove')
 const settings=await zip('#modal button:has-text("Download card files")')
 assert.equal(decodeConfig(settings['HACKMERA.DAT']).settings.stock[1],false)
 assert.equal(decodeConfig(settings['HACKMERA.DAT']).films.length,0)
 await choose('#modal button:has-text("Verify copied files")')
 await p.waitForSelector('#toast:has-text("Copy mismatch")')
 for(const [name,b] of Object.entries(settings))await write(name,b)
 await choose('#modal button:has-text("Verify copied files")')
 await p.waitForSelector('#modal',{state:'hidden'})
 assert.equal(await p.textContent('#stock-count'),'11 / 12')
 await click('#sync')
 assert.equal(await p.textContent('.sync-list label:first-child small'),'Skip')
 await p.keyboard.press('Escape')
 assert.equal(await p.evaluate(()=>attempts),1) // only the explicit request to copy through Chrome
 assert.deepEqual(errors,[])
 console.log('PASS Linux single-click media backup, blocked picker, manual USB copy, corrupt update refused, verified installer, startup and settings verification')
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
