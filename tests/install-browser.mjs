// Optional integration test. Serve the built app, load independent references
// into an isolated tab and use only temporary directories, never a camera.
// LIVE_REFERENCE=1 exercises the two fixed GitHub URLs instead of local fixtures.
import {chromium} from 'playwright'
import {tmpdir} from 'node:os'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises'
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
   await p.addInitScript(()=>{
    Object.defineProperty(navigator,'userAgentData',{value:{platform:'macOS'}})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async name=>{window.copiedName=name}}})
   })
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
   const timeline=p.locator('#install-steps>.step')
   assert.equal(await timeline.count(),7)
   assert.ok(await timeline.evaluateAll(steps=>steps.every((step,i)=>step.offsetHeight>0&&(!i||step.offsetTop>steps[i-1].offsetTop))))
   assert.equal(await p.locator('#install-index,#install-links').count(),0)
   assert.ok(await p.isVisible('.install-aside .features'))
   assert.equal(await p.locator('.camera-view').count(),5)
   assert.ok(await p.locator('.camera-view use').evaluateAll(nodes=>nodes.every(node=>node.getBBox().width>150)))
   assert.equal(await p.textContent('#step-count'),'Step 1 of 7')
   await timeline.last().scrollIntoViewIfNeeded()
   assert.equal(await p.locator('#install-steps>[aria-current="step"]').getAttribute('id'),'step-0')
   assert.ok(await p.isDisabled('#finish-card'))
   assert.ok(await p.isDisabled('#get-reference'))
   assert.ok(await p.isHidden('#photo-reminder'))
   assert.equal(await p.locator('#step-4 h3:has-text("Eject and reconnect")').count(),0)
   await timeline.nth(1).scrollIntoViewIfNeeded()
   if(ref===references.early){
    await click('nav a[href="#camera"]')
    await pick('#animation',['web/public/sunset.jpg','web/public/sunset.jpg'])
    await p.waitForSelector('#clear-animation:visible')
    await click('nav a[href="#install"]')
   }
   await click('#manual-sensor')
   await click('#modal button:has-text("'+ref.sensor+'")')
   await inspect('sensor')
   assert.equal(await p.textContent('#step-count'),'Step 3 of 7')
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
   assert.equal(await p.textContent('#step-count'),'Step 4 of 7')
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
   assert.equal(await p.locator('a.brand').getAttribute('href'),'/')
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
   const installer=await download('#stage')
   const current=await p.textContent('.rename-from code')
   assert.equal(current,'HMXFER.DAT')
   assert.ok(Object.hasOwn(installer,current))
   assert.equal((await p.innerText('#step-5')).split(current).length,2)
   assert.ok(await p.isVisible('#name-placeholder')&&await p.isHidden('#rename-instructions'))
   assert.ok(await p.isDisabled('#copy-name')&&await p.isDisabled('#renamed'))
   const config=decodeConfig(installer['HACKMERA.DAT'])
   assert.equal(config.target,ref.target)
   assert.equal(config.settings.raw,false)
   assert.equal(config.settings.detail,ref===references.early)
   await inspect('transfer')
   const root=await mkdtemp(join(tmpdir(),'hackmera-copy-'))
   try{
    await mkdir(join(root,'DCIM'))
    await writeFile(join(root,'DCIM/PICT0001.jpg'),'test file')
    const put=(name,b)=>writeFile(join(root,name),b)
    const expected=['HACK.BIN','HACKMERA.DAT','HMXFER.DAT']
    if(ref===references.early)expected.splice(2,0,'HMINTRO.DAT')
    assert.deepEqual(Object.keys(installer).sort(),expected)
    assert.deepEqual(await p.locator('#drive-files .added code').allTextContents(),expected)
    for(const [name,b] of Object.entries(installer))await put(name,b)
    await put('HACK.BIN',Buffer.alloc(10))
    await pick('#verify-stage',root)
    await p.waitForSelector('#transfer-status:has-text("Copy mismatch")')
    assert.equal(await p.textContent('#update-name'),'')
    assert.ok(await p.isDisabled('#renamed'))
    await put('HACK.BIN',installer['HACK.BIN'])
    await pick('#verify-stage',root)
    await p.waitForSelector('#update-name:visible')
    assert.equal(await p.textContent('#step-count'),'Step 6 of 7')
    assert.ok(await p.isHidden('#name-placeholder')&&await p.isVisible('#rename-instructions'))
    assert.notEqual(await p.textContent('#update-name'),current)
    await click('#copy-name')
    assert.equal(await p.evaluate(()=>window.copiedName),await p.textContent('#update-name'))
    assert.match(await p.textContent('#update-name'),/^JH_5408\d{12}_[A-F0-9]{8}\.bin$/)
    assert.equal(parseInt((await p.textContent('#update-name')).slice(-12,-4),16),installer['HMXFER.DAT'].reduce((a,b)=>a+b,0))
    await click('#renamed')
    assert.ok(await p.isEnabled('#finish-card'))
    await inspect('startup')
    // A repeat check of a different or incomplete drive must revoke the earlier activation.
    await put('HMXFER.DAT',Buffer.alloc(5))
    await pick('#verify-stage',root)
    await p.waitForSelector('#transfer-status.caution')
    assert.equal(await p.textContent('#update-name'),'')
    assert.ok(await p.isVisible('#name-placeholder')&&await p.isHidden('#rename-instructions'))
    assert.ok(await p.isDisabled('#copy-name')&&await p.isDisabled('#finish-card'))
    assert.ok(!await p.isChecked('#renamed'))
    await click('#confirm')
    assert.ok(await p.isDisabled('#verify-stage'))
   }finally{await rm(root,{recursive:true,force:true})}
   assert.deepEqual(errors,[])
   console.log('PASS',engine.name(),ref.target,process.env.LIVE_REFERENCE?'live GitHub':'local references','CSP, corrupt/mismatched firmware, seven-step visual timeline, ZIP and repeat verification')
  }finally{await browser.close()}
 }
}finally{await service.close()}
