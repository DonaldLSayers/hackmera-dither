import {firefox} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readdir,readFile,mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
// Optional only. A local v008 reference is read into an isolated Firefox tab.
// All writes target a newly created temporary folder, never a camera.
const repository=resolve('.research/repos/charmera-firmware-v008_test')
const reference=join(repository,(await readdir(repository)).find(n=>n.endsWith('.bin')))
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const root=await mkdtemp(join(tmpdir(),'hackmera-staging-'))
const browser=await firefox.launch()
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(7400)
 const click=s=>page.locator(s).click()
 const choose=async(s,path)=>{
  const [ch]=await Promise.all([page.waitForEvent('filechooser'),click(s)])
  await ch.setFiles(path)
 }
 await page.goto('http://127.0.0.1:'+service.httpServer.address().port+'/',{waitUntil:'networkidle'})
 await mkdir(join(root,'DCIM'))
 await copyFile('web/public/sunset.jpg',join(root,'DCIM/PICT0001.jpg'))
 await choose('#choose-card',root)
 await page.waitForSelector('#step-1:visible')
 assert.match(await page.textContent('#family'),/PICT0001.jpg/)
 assert.ok(await page.isDisabled('#next-family'))
 await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await click('#next-family')
 await choose('#base',reference)
 await click('#next-base');await click('#confirm')
 const download=async s=>{
  const [d]=await Promise.all([page.waitForEvent('download'),click(s)])
  return unzipSync(await readFile(await d.path()))
 }
 await download('#recovery');await click('#next-recovery')
 const files=await download('#stage')
 assert.ok(files['HMXFER.DAT'])
 assert.ok(!Object.keys(files).some(s=>s.toLowerCase().startsWith('jh_')))
 for(const [name,data] of Object.entries(files))await writeFile(join(root,name),data)
 await writeFile(join(root,'HMXFER.DAT'),files['HMXFER.DAT'].subarray(0,512))
 await choose('button:has-text("Verify reconnected card")',root)
 await page.waitForSelector('#transfer-status:has-text("Copy mismatch")')
 assert.equal(await page.locator('#update-name').textContent(),'')
 assert.ok(await page.isHidden('#step-5'))
 await writeFile(join(root,'HMXFER.DAT'),files['HMXFER.DAT'])
 await choose('button:has-text("Verify reconnected card")',root)
 await page.waitForSelector('#step-5 .filename:visible')
 assert.match(await page.textContent('#update-name'),/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
 console.log('PASS Firefox read-only first install, unknown JPEG, recovery gate, inactive ZIP, truncated and verified file checks')
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
