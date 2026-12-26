// Optional integration test. Serve the built app, load independent references
// into an isolated tab and use only temporary directories, never a camera.
// LIVE_REFERENCE=1 exercises the two fixed GitHub URLs instead of local fixtures.
import {chromium} from 'playwright'
import {testDrive} from './browser-drive.mjs'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {decodeConfig} from '../web/card.js'
const headers=JSON.parse(await readFile('vercel.json')).headers[0].headers
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0,headers:Object.fromEntries(headers.map(({key,value})=>[key,value]))}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const fixture=r=>join('.research/repos',r.repo,r.file)
try{
 for(const [engine,ref] of [[chromium,references.early],[chromium,references.late]]){
  const browser=await engine.launch()
  try{
   const p=await browser.newPage({viewport:{width:1150,height:840}})
   p.setDefaultTimeout(9500)
   const errors=[],requests=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('request',req=>{
    if(req.url().startsWith(base)||req.url().startsWith('blob:'))return
    requests.push(req)
   })
   const click=s=>p.locator(s).click()
   const download=async s=>{
    const [d]=await Promise.all([p.waitForEvent('download'),click(s)])
    return unzipSync(await readFile(await d.path()))
   }
   const pick=async (s,f)=>{
    const [input]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
    await input.setFiles(f)
   }
   const inspect=async name=>{
    await p.evaluate(()=>document.fonts.ready)
    if(process.env.SCREENSHOTS)await p.screenshot({path:'build/'+ref.target+'-'+name+'.png',fullPage:true})
    for(const width of [320,390,760,1024,1150]){
     await p.setViewportSize({width,height:840})
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' exceeds '+width)
    }
   }
   const data=await readFile(fixture(ref))
   let fail=true
   await p.route('https://raw.githubusercontent.com/**',r=>{
    if(fail)return r.fulfill({body:Buffer.alloc(data.length),headers:{'access-control-allow-origin':'*'}})
    if(process.env.LIVE_REFERENCE)return r.continue()
    return r.fulfill({body:data,headers:{'access-control-allow-origin':'*'}})
   })
   await p.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{value:{platform:'macOS'}}))
   await p.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
   await inspect('intro')
   const hardware=p.getByRole('button',{name:'on some hardware versions'})
   assert.equal(await hardware.evaluate(el=>getComputedStyle(el).textDecorationLine),'underline')
   await hardware.press('Enter')
   const popup=p.getByRole('dialog',{name:'Does my Charmera support RAW?'})
   assert.ok(await popup.isVisible())
   assert.match(await popup.innerText(),/SP140A.*v008[\s\S]*OV9732.*v012[\s\S]*unedited JPEG/)
   await inspect('hardware')
   await p.keyboard.press('Escape')
   assert.ok(await hardware.evaluate(el=>document.activeElement===el))
   assert.ok(await p.isVisible('#step-0'))
   await click('#manual')
   await click('#manual-sensor')
   await click('#modal button:has-text("'+ref.sensor+'")')
   await inspect('sensor')
   await click('#next-family')
   await inspect('firmware')
   assert.equal(requests.length,0)
   await click('#get-reference')
   await p.waitForSelector('#build-id.caution')
   assert.ok(await p.isDisabled('#next-base'))
   assert.match(await p.textContent('#build-id'),/discarded/)
   await pick('#base',fixture(ref===references.early?references.late:references.early))
   await p.waitForSelector('#build-id:has-text("blocked")')
   assert.ok(await p.isDisabled('#next-base'))
   fail=false
   await click('#get-reference')
   await p.waitForSelector('#build-id:not(:has-text("Getting")):visible',{timeout:35000})
   assert.equal(await p.isEnabled('#next-base'),true,await p.textContent('#build-id'))
   assert.equal(requests.length,2)
   for(const req of requests){
    assert.equal(req.method(),'GET')
    assert.equal(req.postData(),null)
    assert.equal(req.url(),'https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file)
   }
   await inspect('verified')
   await click('#next-base')
   assert.equal(await p.textContent('#step-count'),'Step 3 of 4')
   assert.equal(await p.locator('#progress li').count(),4)
   assert.doesNotMatch(await p.textContent('#wizard'),/Save a way back|FAT32|Try direct access|Download recovery ZIP/i)
   assert.ok(await p.isDisabled('#stage')&&await p.isDisabled('#package'))
   await click('#confirm')
   assert.ok(await p.isEnabled('#stage')&&await p.isEnabled('#package'))
   await inspect('copy')
   await click('nav a[href="#restore"]')
   await p.waitForSelector('#page-restore:visible')
   await click('nav a[href="#install"]')
   await p.waitForSelector('#step-3:visible')
   assert.ok(await p.isChecked('#confirm'))
   await click('#reader-guide summary')
   const installer=await download('#package')
   const config=decodeConfig(installer['HACKMERA.DAT'])
   assert.equal(config.target,ref.target)
   assert.equal(config.settings.raw,false)
   assert.equal(config.settings.detail,ref===references.early)
   await inspect('transfer')
   {
    const put=await testDrive(p)
    for(const [name,b] of Object.entries(installer))await put(name,b)
    await put('HACK.BIN',Buffer.alloc(10))
    await click('#verify-reader')
    await p.waitForSelector('#transfer-status:has-text("Copy mismatch")')
    assert.ok(await p.isHidden('#step-4'))
    await put('HACK.BIN',installer['HACK.BIN'])
    await click('#verify-reader')
    await p.waitForSelector('#step-4:visible')
    assert.ok(await p.isHidden('#activate-update'))
    await inspect('startup')
   }
   assert.deepEqual(errors,[])
   console.log('PASS',engine.name(),ref.target,process.env.LIVE_REFERENCE?'live GitHub':'local references','CSP, corrupt/mismatched firmware, four-step installation','and microSD verification')
  }finally{await browser.close()}
 }
}finally{await service.close()}
