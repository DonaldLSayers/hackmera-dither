// Exercise Chromium's directory handles on its private, temporary file system.
// No picker opens and no removable drive is used.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {exercised} from './fixtures.mjs'
import {cardId,defaultSettings,encodeConfig} from '../web/model.js'
import {decodeConfig} from '../web/card.js'
import {originalLibrary} from './library.mjs'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 await originalLibrary(page)
 page.setDefaultTimeout(7500)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const click=s=>page.locator(s).click()
 await page.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{value:{platform:'macOS'}}))
 await page.goto(base,{waitUntil:'networkidle',timeout:30000})
 for(const target of ['v008','v012']){
  const films=exercised(),settings={...defaultSettings(),stock:Array(12).fill(true),target,active:cardId(films[1].id)}
  const data=encodeConfig(films,settings)
  await page.evaluate(async({data,target})=>{
   const disk=await navigator.storage.getDirectory()
   window.showDirectoryPicker=async()=>disk
   await disk.getDirectoryHandle('DCIM',{create:true})
   window.writeTestFile=async(name,bytes)=>{
    const dest=await disk.getFileHandle(name,{create:true})
    const stream=await dest.createWritable()
    await stream.write(bytes)
    await stream.close()
   }
   await writeTestFile('HACKMERA.DAT',new Uint8Array(data))
   await writeTestFile('HACK.BIN',new Uint8Array(65536))
   await writeTestFile('HACKLOG.TXT','Hackmera 0.2.2-dev '+target+' at 00120000\r\nReady. Films 4.')
   window.readCard=async()=>Array.from(new Uint8Array(await (await (await disk.getFileHandle('HACKMERA.DAT')).getFile()).arrayBuffer()))
  },{data:[...data],target})
  await click('#choose-card')
  await page.waitForSelector('#installed:visible')
  assert.equal(await page.isDisabled('#raw'),target==='v012')
  assert.equal(await page.isDisabled('#detail'),target==='v012')
  await click('nav a[href="#camera"]')
  await page.waitForSelector('#page-camera:visible')
  assert.equal(await page.isVisible('#quality-unavailable'),target==='v012')
  assert.equal(await page.isVisible('#raw-guide'),target==='v008')
  await click('nav a[href="#films"]')
  assert.match(await page.textContent('#preview-help'),target==='v008'?/How to shoot RAW/:/This camera shoots JPEG only/)
  await click('#builtins summary')
  assert.equal(await page.locator('#stock input:checked').count(),12)
  await click('#stock label:nth-child(2) input')
  await click('#advanced')
  for(const [width,height] of [[1366,768],[1152,648],[1024,600],[900,650],[768,980],[390,715],[320,550]]){
   await page.setViewportSize({width,height})
   if(width<=760){
    // Both scrolling sections must leave the controls reachable under their headers.
    await click('#stock label:last-child input')
    await click('#stock label:last-child input')
    await click('#basic')
    await page.locator('.sizes button:last-child').click({trial:true})
    await click('#advanced')
    await page.locator('#s-tint').click({trial:true})
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'Overflow at '+width)
   for(const selector of ['#export','#sync']){
    const box=await page.locator(selector).boundingBox()
    assert.ok(box.y>=0&&box.y+box.height<=height,selector+' offscreen at '+width)
   }
  }
  await page.setViewportSize({width:1280,height:720})
  await click('#stock label:nth-child(2) input')
  await click('nav a[href="#camera"]')
  await click('#manage-card')
  await click('[aria-label="Remove PINE 400"]')
  await page.waitForSelector('.manage-status:has-text("Normal")')
  const changed=encodeConfig(films,{...settings,flash:1})
  await page.evaluate(b=>writeTestFile('HACKMERA.DAT',new Uint8Array(b)),[...changed])
  await click('button:has-text("Apply removals")')
  await page.waitForSelector('#toast:has-text("card changed")')
  assert.deepEqual(await page.evaluate(()=>readCard()),[...changed])
  await page.evaluate(b=>writeTestFile('HACKMERA.DAT',new Uint8Array(b)),[...data])
  await click('button:has-text("Apply removals")')
  await page.waitForSelector('#modal',{state:'hidden'})
  const result=decodeConfig(new Uint8Array(await page.evaluate(()=>readCard())))
  const before=decodeConfig(data)
  assert.deepEqual(result.films,before.films.filter((_,i)=>i!==1))
  assert.deepEqual(result.settings,before.settings)
  assert.equal(result.active,0)
  assert.equal(await page.locator('.card-look').count(),3)
  await click('#connect');await click('#modal button:has-text("Remember this card")')
  await page.waitForSelector('#modal',{state:'hidden'})
  await page.selectOption('#start',{index:2})
  await page.reload({waitUntil:'networkidle',timeout:30000})
  await page.waitForSelector('#card-strip:visible')
  assert.match(await page.textContent('#card-strip'),new RegExp(target))
  assert.equal(await page.locator('.card-look').count(),3)
  assert.equal(await page.inputValue('#start'),'Video')
  await click('#reset-camera')
  assert.equal(await page.inputValue('#start'),'Menu')
  await page.selectOption('#start',{index:1})
  await click('#send')
  await click('#modal button:has-text("Write and verify")')
  await page.waitForSelector('#modal',{state:'hidden'})
  const saved=await page.evaluate(async()=>{
   const disk=await navigator.storage.getDirectory()
   const file=async name=>(await disk.getFileHandle(name)).getFile()
   return {config:[...new Uint8Array(await (await file('HACKMERA.DAT')).arrayBuffer())],module:(await file('HACK.BIN')).size}
  })
  const synced=decodeConfig(new Uint8Array(saved.config))
  assert.equal(synced.settings.start,1)
  assert.equal(synced.target,target)
  assert.equal(saved.module,65536)
  assert.equal(synced.films.length,4)
  assert.ok(synced.films.some(f=>f.name==='TRY-X 400'))
  assert.ok(!synced.films.some(f=>f.name==='PINE 400'))
  await click('#connect');await click('#modal button:has-text("Disconnect")')
  await click('nav a[href="#install"]')
  await page.reload({waitUntil:'networkidle',timeout:30000})
  assert.ok(await page.isHidden('#card-strip')&&await page.isHidden('#saved-card'))
  console.log('PASS',target,'Chromium private drive, stale card write refused, removal, automatic reconnect, sync, verification and forget')
 }
 assert.deepEqual(errors,[])
}finally{await service.close();await browser.close()}
