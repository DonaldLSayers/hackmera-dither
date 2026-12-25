import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readdir,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {testDrive} from './browser-drive.mjs'
const repository=resolve('.research/repos/charmera-firmware-v008_test')
const reference=join(repository,(await readdir(repository)).find(n=>n.endsWith('.bin')))
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(9500)
 const click=s=>page.locator(s).click()
 await page.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
 const put=await testDrive(page)
 await put('DCIM/PICT0001.jpg',await readFile('web/public/sunset.jpg'))
 await click((await page.textContent('#other-access')).includes('Try direct')?'#other-access':'#choose-card')
 await page.waitForSelector('#step-1:visible')
 assert.match(await page.textContent('#family'),/PICT0001.jpg/)
 assert.ok(await page.isDisabled('#next-family'))
 await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await click('#next-family')
 const [ch]=await Promise.all([page.waitForEvent('filechooser'),click('#base')])
 await ch.setFiles(reference)
 await click('#next-base');await click('#confirm')
 await Promise.all([page.waitForEvent('download'),click('#recovery')])
 await click('#next-recovery')
 await click('#stage')
 await page.waitForSelector('#transfer-guide:visible')
 await page.evaluate(async()=>{
  const names=[]
  for await(const n of (await navigator.storage.getDirectory()).keys())names.push(n)
  if(names.some(n=>/^JH_/i.test(n)))throw Error('Update already active')
  window.complete=await (await readTestFile('HMXFER.DAT')).arrayBuffer()
  await putTestFile('HMXFER.DAT',complete.slice(0,512))
 })
 await click('#verify-stage')
 await page.waitForSelector('#transfer-status:has-text("Copy mismatch")')
 assert.equal(await page.locator('#update-name').textContent(),'')
 assert.ok(await page.isHidden('#step-5'))
 await page.evaluate(()=>putTestFile('HMXFER.DAT',complete))
 await click('#verify-stage')
 await page.waitForSelector('#step-5 .filename:visible')
 assert.match(await page.textContent('#update-name'),/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
 console.log('PASS Chromium first install, unknown JPEG, recovery gate, inactive copy, truncated and verified file checks')
}finally{await service.close();await browser.close()}
