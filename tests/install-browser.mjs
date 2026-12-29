// Optional integration test. Serve the built app, load independent references
// into an isolated tab and use only temporary directories, never a camera.
// LIVE_REFERENCE=1 exercises the two fixed GitHub URLs instead of local fixtures.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {pack} from '../web/kit.js'
import {starters,defaultSettings} from '../web/model.js'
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
   await p.addInitScript(()=>{
    Object.defineProperty(navigator,'userAgentData',{value:{platform:'macOS'}})
   })
   await p.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
   assert.equal(await p.evaluate(()=>document.featurePolicy.allowsFeature('camera')),false)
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
   assert.doesNotMatch(await p.textContent('#page-install'),/Start with a saved JPEG|Skip for now/)
   assert.equal(await p.textContent('#base'),'I already have my .bin file')
   assert.ok(await p.isVisible('#choose-card')&&await p.isVisible('#check-jpeg'))
   const timeline=p.locator('#install-steps>.step')
   assert.equal(await timeline.count(),6)
   assert.ok(await timeline.evaluateAll(steps=>steps.every((step,i)=>step.offsetHeight>0&&(!i||step.offsetTop>steps[i-1].offsetTop))))
   assert.equal(await p.locator('#install-index,#install-links').count(),0)
   assert.ok(await p.isVisible('.install-aside .features'))
   const coverage=/installation on three cameras and restored Kodak software on one of them/
   assert.match(await p.textContent('#compatibility'),coverage)
   const cameras=p.locator('#install-steps .startup .camera-view')
   assert.equal(await cameras.count(),5)
   assert.ok(await cameras.locator('use').evaluateAll(nodes=>nodes.every(node=>node.getBBox().width>150)))
   assert.match(await cameras.nth(1).getAttribute('aria-label'),/Upgrad\.\.\. .*not poweroff.*70 percent/)
   assert.match(await cameras.nth(2).getAttribute('aria-label'),/100 percent.*Power button/)
   assert.match(await p.locator('#install-steps .startup').innerText(),/not poweroff.*100%.*hold Power/)
   assert.equal(await p.textContent('#step-count'),'Step 1 of 6')
   await timeline.last().scrollIntoViewIfNeeded()
   assert.equal(await p.locator('#install-steps>[aria-current="step"]').getAttribute('id'),'step-0')
   assert.equal(await p.locator('#verify-stage,#copy-name,#renamed,#finish-card').count(),0)
   assert.ok(await p.isDisabled('#get-reference'))
   assert.ok(await p.isHidden('#photo-reminder'))
   assert.doesNotMatch(await p.textContent('#step-4')+await p.textContent('#step-5'),/reconnect|rename|HMXFER|Check files on camera/i)
   await timeline.nth(1).scrollIntoViewIfNeeded()
   await click('#manual-sensor')
   await click('#modal button:has-text("'+ref.sensor+'")')
   await inspect('sensor')
   assert.equal(await p.textContent('#step-count'),'Step 3 of 6')
   assert.match(await p.textContent('#build-help'),ref===references.early?coverage:/only been tested in simulation/)
   await inspect('firmware')
   assert.equal(requests.length,0)
   await click('#get-reference')
   await p.waitForSelector('#build-id.caution')
   assert.ok(await p.isDisabled('#confirm'))
   assert.match(await p.textContent('#build-id'),/discarded/)
   await pick('#base',fixture(ref===references.early?references.late:references.early))
   await p.waitForSelector('#build-id:has-text("blocked")')
   assert.ok(await p.isDisabled('#confirm'))
   fail=false
   await click('#get-reference')
   await p.waitForSelector('#build-id:not(:has-text("Getting")):visible',{timeout:35000})
   assert.equal(await p.isEnabled('#confirm'),true,await p.textContent('#build-id'))
   assert.equal(requests.length,2)
   for(const req of requests){
    assert.equal(req.method(),'GET')
    assert.equal(req.postData(),null)
    assert.equal(req.url(),'https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file)
   }
   await inspect('verified')
   assert.equal(await p.textContent('#step-count'),'Step 4 of 6')
   assert.doesNotMatch(await p.textContent('#wizard'),/Save a way back|FAT32|Try direct access|Download recovery ZIP|Other ways to copy|Copy installer to camera|card reader/i)
   assert.ok(await p.isDisabled('#stage'))
   assert.ok(await p.locator('#extract-zip').evaluate(node=>node.getBoundingClientRect().top>=document.getElementById('stage').getBoundingClientRect().bottom))
   await click('#confirm')
   assert.ok(await p.isEnabled('#stage'))
   await inspect('copy')
   await click('nav a[href="#restore"]')
   await p.waitForSelector('#page-restore:visible')
   await click('nav a[href="#films"]')
   await p.waitForSelector('#page-films:visible')
   assert.equal(await p.locator('a.brand').getAttribute('href'),'./')
   await click('a.brand img')
   await p.waitForSelector('#step-3:visible')
   assert.equal(p.url(),base+'/')
   assert.ok(await p.isChecked('#confirm'))
   await p.goBack()
   await p.waitForSelector('#page-films:visible')
   await click('a.brand')
   await p.waitForSelector('#step-3:visible')
   assert.equal(p.url(),base+'/')
   assert.ok(await p.isChecked('#confirm'))
   assert.equal(await p.textContent('#step-count'),'Step 5 of 6')
   let pickers=0
   p.on('filechooser',()=>pickers++)
   const installer=await download('#stage')
   const update=Object.keys(installer).find(n=>n.startsWith('JH_'))
   assert.match(update,/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
   const image=installer[update]
   assert.equal(image.length,0x169000)
   assert.equal(Buffer.from(image).readUInt32LE(0x1fae8),0xe1a00000,'retain the camera clock')
   assert.equal(Buffer.from(image.subarray(0x218d0,0x218dc)).toString(),update.slice(7,19))
   assert.equal(parseInt(update.slice(-12,-4),16),image.reduce((a,b)=>a+b,0))
   const expected=['HACK.BIN','HACKMERA.DAT']
   assert.ok(!('HMINTRO.DAT' in installer))
   expected.push(update)
   assert.deepEqual(Object.keys(installer),expected)
   const module=await readFile('web/public/kit/'+ref.target+'.arm')
   const manifest=JSON.parse(await readFile('web/public/kit/manifest.json'))
   const original=await pack({target:ref.target,base:data,module,manifest,films:starters(),settings:defaultSettings()})
   assert.ok(Buffer.from(image).equals(original.install[update]))
   assert.ok(module.equals(installer['HACK.BIN']))
   const config=decodeConfig(installer['HACKMERA.DAT'])
   assert.equal(config.target,ref.target)
   assert.equal(config.settings.raw,false)
   assert.equal(config.settings.detail,ref===references.early)
   assert.equal(await p.textContent('#step-count'),'Step 6 of 6')
   assert.equal(await timeline.last().getAttribute('aria-current'),'step')
   assert.deepEqual(await p.locator('#drive-files .added code').allTextContents(),expected)
   assert.match(await p.innerText('#step-5'),/finishes writing all the files, unplug USB-C[\s\S]*Turn the camera on[\s\S]*100%[\s\S]*Startup Mode/)
   assert.doesNotMatch(await p.innerText('#step-5'),/\beject/i)
   assert.equal(await p.locator('#step-5 button:visible,#step-5 input:visible').count(),1)
   assert.ok(await p.isVisible('#startup-snapshot'))
   await inspect('transfer')
   assert.equal(pickers,0)
   await click('#confirm')
   assert.ok(await p.isDisabled('#stage'))
   assert.ok(await p.isHidden('#zip-status'))
   assert.equal(await p.textContent('#step-count'),'Step 4 of 6')
   assert.ok(!(await p.textContent('#drive-files')).includes(update))
   assert.deepEqual(errors,[])
   console.log('PASS',engine.name(),ref.target,process.env.LIVE_REFERENCE?'live GitHub':'local references','CSP, corrupt/mismatched firmware, six-step timeline, exact ready-to-copy ZIP, on-camera confirmation')
  }finally{await browser.close()}
 }
}finally{await service.close()}
