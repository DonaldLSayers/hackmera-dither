import {chromium,firefox} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
try{
 const chrome=await chromium.launch()
 try{
  const page=await chrome.newPage({viewport:{width:1366,height:768}})
  let attempts=0
  await page.route(/\.css(?:\?.*)?$/,route=>++attempts===1?route.abort():route.continue())
  await page.goto(base+'/#films',{waitUntil:'networkidle'})
  await page.waitForSelector('#export:visible',{timeout:5000})
  assert.equal(attempts,2)
  assert.equal(await page.locator('#page-films').evaluate(n=>getComputedStyle(n).display),'grid')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1))
  await page.unrouteAll()
  await page.route(/\.css(?:\?.*)?$/,route=>route.abort())
  await page.reload({waitUntil:'networkidle'})
  assert.ok(await page.isVisible('#modal button:has-text("Reload")'))
  assert.ok(await page.isHidden('#page-films'))
  console.log('PASS stylesheet retry and failed load recovery')
 }finally{await chrome.close()}
 for(const engine of [firefox,chromium]){
  const browser=await engine.launch()
  try{
   const p=await browser.newPage({viewport:{width:980,height:780}})
   const errors=[],requests=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('request',req=>requests.push(req.url()))
   if(engine===chromium)await p.addInitScript(()=>{delete window.showDirectoryPicker})
   await p.goto(base+'/#camera',{waitUntil:'networkidle'})
   const title=p.locator('#modal-title')
   assert.equal(await title.innerText(),'Open Hackmera in Chromium')
   assert.ok(await p.isVisible('#modal[open]'))
   assert.ok(await p.isHidden('#page-camera'))
   assert.equal(await p.inputValue('#dialog-content input'),base+'/')
   if(process.env.SCREENSHOTS)await p.screenshot({path:'build/popup-'+engine.name()+'.png'})
   await p.setViewportSize({width:320,height:680})
   assert.ok(await p.locator('#modal').evaluate(m=>m.scrollWidth<=m.clientWidth))
   await p.click('#dialog-content button:has-text("View features")')
   assert.ok(await p.isVisible('.features'))
   await p.click('#hardware-info')
   assert.match(await title.innerText(),/support RAW/)
   assert.ok(await p.locator('#modal').evaluate(m=>m.scrollWidth<=m.clientWidth))
   await p.click('#dialog-content button:has-text("Got it")')
   await p.click('nav a[href="#restore"]')
   await p.waitForSelector('#page-restore:visible')
   assert.ok(await p.isVisible('#restore-overview li:first-child'))
   assert.ok(await p.isHidden('#restore-work'))
   await p.click('nav a[href="#install"]')
   await p.click('#choose-card')
   assert.ok(await p.isVisible('#modal[open]'))
   assert.deepEqual(errors,[])
   assert.ok(!requests.some(url=>url.includes('/kit/')||url.includes('/assets/app-')||url.includes('sunset.jpg')))
   console.log('PASS',engine.name(),'without directory access shows the Chromium popup and does not start the app')
  }finally{await browser.close()}
 }

 // Brave without its folder access flag gets setup steps instead
 const browser=await chromium.launch()
 try{
  const p=await browser.newPage({viewport:{width:320,height:680}})
  await p.addInitScript(()=>{delete window.showDirectoryPicker;navigator.brave={isBrave:async()=>true}})
  await p.goto(base+'/#camera',{waitUntil:'networkidle'})
  assert.equal(await p.innerText('#modal-title'),'Turn on drive access in Brave')
  assert.equal(await p.inputValue('#dialog-content input'),'brave://flags/#file-system-access-api')
  assert.ok(await p.locator('#modal').evaluate(m=>m.scrollWidth<=m.clientWidth))
  await p.click('#dialog-content button:has-text("View features")')
  await p.click('#choose-card')
  assert.ok(await p.isVisible('#modal[open]'))
  console.log('PASS Brave without folder access shows how to enable it')
 }finally{await browser.close()}
}finally{await service.close()}
