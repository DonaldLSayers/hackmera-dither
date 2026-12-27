import {chromium} from 'playwright'
import {preview} from 'vite'
import {readFile,mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {unzipSync} from 'fflate'
import {syntheticDNG} from './dng.mjs'
import {starters} from './fixtures.mjs'
import {defaultSettings,encodeConfig,checksum,extract} from '../web/model.js'
import {decodeConfig} from '../web/card.js'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
if(process.env.SITE_URL&&process.env.CARD)throw Error('Use only synthetic cards on the published site.')
const root=await mkdtemp(join(tmpdir(),'hackmera-synthetic-'))
const card=process.env.CARD||root
const raw=syntheticDNG()
const checked=b=>{b.writeUInt32LE(checksum(b.subarray(8)),4);return b}
try{
 if(!process.env.CARD){
  const jpg=await readFile('web/public/sunset.jpg')
  const config=encodeConfig(starters(),{...defaultSettings(),target:'v008'})
  for(const name of ['DCIM','RAW','HMETA'])await mkdir(join(root,name))
  const state=Buffer.alloc(28);state.write('HMS1');state.set(config.slice(4,8),8)
  state.writeUInt32LE(3,12);state.set([0,0,1,1,31,0],20)
  const record=Buffer.alloc(100);record.write('HMR1');record.writeUInt32LE(jpg.length,8);record[16]=3;record[96]=2;record[97]=8
  record.writeUInt16LE(129,98)
  const files={'HACKLOG.TXT':'Hackmera 0.2.0-dev v008 at 00120000\r\nReady. Films 4. RAW support 1. Startup 0.',
   'HACK.BIN':Buffer.alloc(65536),'HACKMERA.DAT':config,'HMST1.DAT':checked(state),'HMETA/PICT0001.HMR':checked(record),
   'DCIM/PICT0001.JPG':jpg,'DCIM/PICT0002.JPG':jpg,'RAW/PICT0002.DNG':raw,'HMVOL.TXT':'{"capacity":32000000000,"cluster":32768}'}
  for(const [name,data] of Object.entries(files))await writeFile(join(root,name),data)
 }
 for(const browserType of [chromium]){
  const browser=await browserType.launch()
  try{
   const p=await browser.newPage({viewport:{width:1360,height:820}})
   p.setDefaultTimeout(7500)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('request',req=>{if(!req.url().startsWith(base)&&!req.url().startsWith('blob:'))errors.push('non-local request')})
   // Exercise the read-only fallback for directories blocked by Chromium.
   await p.addInitScript(()=>{
    Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}})
    window.directAttempts=0
    window.showDirectoryPicker=async()=>{window.directAttempts++;throw new DOMException('Cancelled','AbortError')}
   })
   await p.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
   const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
   async function connect(selector){
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click(selector)])
    await chooser.setFiles(card)
   }
   assert.ok(await p.isHidden('#camera-guide'))
   await connect('#open-once')
   await p.waitForSelector('#installed:visible')
   assert.ok(await p.isHidden('#install-risk'))
   assert.ok(await p.isVisible('#camera-guide'))
   assert.equal(await p.locator('#camera-guide h3').count(),4)
   const guide=await p.innerText('#camera-guide')
   assert.match(guide,/Date & Time.*Set Date/)
   assert.match(guide,/hold Play until the flash mode appears/)
   assert.match(guide,/hold Play for 2 seconds.*Delete Current/)
   assert.deepEqual(await p.locator('.flash-reference h4').allTextContents(),['Date stamp off','Date stamp on'])
   assert.deepEqual((await p.locator('.flash-modes span:not([aria-hidden])').allTextContents()).map(s=>s.trim()),['Auto','On','Off'])
   assert.deepEqual(await p.locator('.flash-labels svg').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['FLASH AUTO','FLASH ON','FLASH OFF'])
   await p.waitForFunction(()=>document.querySelector('.flash-labels use').getBBox().width>0)
   assert.deepEqual(await p.locator('.flash-labels use').evaluateAll(nodes=>nodes.map(n=>{
    const b=n.getBBox()
    return [b.x,b.y,b.width,b.height]
   })),[[4,2,60,7],[4,2,48,7],[4,2,54,7]])
   assert.match(await text('.flash-date'),/top of the screen.*below the calendar.*Normal.*filter or film simulation/s)
   if(!process.env.CARD){
    assert.match(await text('#guide-film-name'),/^after dark$/i)
    assert.ok(await p.isHidden('#guide-pair'),'old firmware cannot promise paired RAW deletion')
    for(const width of [320,390,625,626,1360]){
     await p.setViewportSize({width,height:820})
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'camera guide at '+width)
     assert.ok(await p.locator('.flash-reference').evaluate(box=>{
      const {left,right}=box.getBoundingClientRect()
      return [...box.querySelectorAll('svg')].every(svg=>{
       const r=svg.getBoundingClientRect()
       return r.width>0&&r.left>=left-1&&r.right<=right+1
      })
     }),'All flash examples fit at '+width)
     if(process.env.SCREENSHOTS)await p.locator('#installed').screenshot({path:'build/guide-'+width+'.png'})
    }
   }
   await click('nav a[href="#gallery"]')
   await p.waitForSelector('#page-gallery:visible')
   assert.equal(await p.evaluate(()=>directAttempts),0)
   await p.waitForSelector('#grid .tile:first-child canvas')
   assert.match(await text('#card-strip'),/SP140A · v008/)
   assert.equal(await p.locator('.card-look').count(),4)
   assert.ok(await p.isChecked('#raw'))
   const rotate=p.getByRole('button',{name:'Rotate 90° clockwise'})
   const angle=()=>p.locator('.frame canvas').evaluate(c=>c.style.transform)
   if(!process.env.CARD){
    await p.fill('#gallery-search','unmatched')
    assert.ok(await p.isVisible('#media-empty button:has-text("Clear search")'))
    assert.equal(await p.locator('#grid .tile').count(),0)
    await click('#media-empty button:has-text("Clear search")')
    await p.fill('#gallery-search','0002.jpg')
    assert.equal(await p.locator('#grid .tile').count(),1)
    await click('#grid .tile')
    await rotate.click()
    assert.equal(await angle(),'rotate(90deg)')
    const [original]=await Promise.all([p.waitForEvent('download'),click('#lightbox button:has-text("Download original")')])
    assert.ok((await readFile(await original.path())).equals(await readFile('web/public/sunset.jpg')))
    for(const width of [320,390,1360]){
     await p.setViewportSize({width,height:820})
     assert.ok(await p.locator('.frame').evaluate(frame=>{
      const b=frame.getBoundingClientRect(),c=frame.querySelector('canvas'),r=c.getBoundingClientRect()
      return Math.abs(b.width-r.width)<1&&Math.abs(b.height-r.height)<1&&Math.abs(c.offsetWidth-b.height)<1
       &&frame.scrollWidth===frame.clientWidth&&frame.scrollHeight===frame.clientHeight
     }),'Rotated gallery photo clipped at '+width)
    }
    await click('#lightbox button:has-text("View RAW")')
    await p.waitForSelector('.frame canvas')
    assert.equal(await text('.photo-bar strong'),'PICT0002.DNG')
    assert.equal(await angle(),'rotate(90deg)')
    await rotate.click()
    await rotate.click()
    await click('#lightbox button:has-text("View JPEG")')
    await p.waitForSelector('.frame canvas')
    assert.equal(await text('.photo-bar strong'),'PICT0002.JPG')
    assert.equal(await angle(),'rotate(270deg)')
    await click('#lightbox button:has-text("Edit simulation")')
    await p.waitForSelector('#page-films:visible')
    assert.equal(await text('#photo-name'),'PICT0002.DNG')
    assert.equal(await p.locator('#output').evaluate(c=>c.style.transform),'rotate(270deg)')
    await click('nav a[href="#gallery"]')
    await p.waitForSelector('#grid .tile:first-child canvas')
    assert.equal(await p.locator('#grid .tile').count(),2)
   }
   // The newest JPEG has no battery record. Identify the older reading.
   if(!process.env.CARD)assert.match(await text('#card-strip'),/2\/3 bars at PICT0001/)
   await click('#grid .tile:first-child')
   await p.waitForSelector('#lightbox .frame canvas')
   const label=process.env.CARD?'AFTER DARK':'PINE 400'
   assert.equal(await text('.metadata h2'),label)
   assert.equal(await angle(),'rotate(0deg)')
   await click('#lightbox button:has-text("100%")')
   await p.waitForSelector('.frame.magnified')
   await rotate.click()
   assert.ok(await p.locator('.frame').evaluate(frame=>{
    const c=frame.querySelector('canvas'),b=c.getBoundingClientRect()
    return b.width===c.height&&b.height===c.width&&frame.scrollWidth===Math.max(frame.clientWidth,c.height)
     &&frame.scrollHeight===Math.max(frame.clientHeight,c.width)
   }),'Rotated image should scroll to all four edges at 100%')
   if(!process.env.CARD&&process.env.SCREENSHOTS)await p.screenshot({path:'build/viewer-'+browserType.name()+'.png'})
   await p.keyboard.press('ArrowRight')
   await p.waitForSelector('#lightbox .frame canvas')
   assert.equal(await angle(),'rotate(0deg)')
   assert.equal(await text('.metadata h2'),process.env.CARD?'AFTER DARK':'Monochrome')
   if(!process.env.CARD){
    assert.match(await text('.metadata'),/Shutter to JPEG\s*1\.29 s/)
    assert.doesNotMatch(await text('#lightbox'),/Open in editor|Open RAW in editor|Open JPEG as reference|Edit simulation/)
   }
   const second=await text('.photo-bar strong')
   await p.keyboard.press('ArrowLeft')
   await p.waitForSelector('#lightbox .frame canvas')
   assert.notEqual(await text('.photo-bar strong'),second)
   await p.keyboard.press('ArrowRight')
   await p.waitForSelector('#lightbox .frame canvas')
   assert.equal(await text('.photo-bar strong'),second)
   await p.keyboard.press('Escape')
   await click('#raw-tab')
   await p.waitForSelector('#grid .tile:first-child canvas')
   await click('#grid .tile:first-child')
   await p.waitForSelector('.frame canvas')
   assert.equal(await text('.metadata h2'),label)
   await click('#lightbox button:has-text("Edit simulation")')
   await p.waitForSelector('#page-films:visible')
   assert.equal(await text('#name'),label)
   assert.match(await text('#photo-name'),/\.DNG$/i)
   await click('#source');await click('#modal button:has-text("Latest RAW")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.match(await text('#photo-name'),/\.DNG$/i)
   await click('nav a[href="#camera"]')
   await click('#raw');assert.match(await text('#mirror-text'),/Unsynced/)
   await click('#reset-camera');assert.ok(await p.isChecked('#raw'))
   await click('#raw');await click('#send')
   const [download]=await Promise.all([p.waitForEvent('download'),click('#modal button:has-text("Download card files")')])
   const data=unzipSync(await readFile(await download.path()))
   const result=decodeConfig(data['HACKMERA.DAT'])
   assert.equal(result.settings.raw,false)
   assert.equal(result.films[3].name,'AFTER DARK')
   assert.equal(result.target,'v008')
   await click('#modal button:has-text("Done")')
   if(!process.env.CARD){
    const configPath=join(root,'HACKMERA.DAT')
    const original=await readFile(configPath)
    const cfg=decodeConfig(original)
    await click('nav a[href="#films"]')
    const [png]=await Promise.all([p.waitForEvent('download'),click('[aria-label="Export PINE 400 from camera as PNG"]')])
    assert.equal(png.suggestedFilename(),'PINE 400.png')
    assert.deepEqual(extract(await readFile(await png.path())),cfg.films[1])
    await click('.card-look:has-text("PINE 400")')
    await p.locator('#s-brightness').fill('37')
    await click('#sync')
    assert.equal(await text('.sync-list label:has-text("PINE 400") small'),'Update')
    assert.equal(await text('.sync-list label:has-text("SILVER 800") small'),'Keep')
    await click('.sync-list label:has-text("SILVER 800") input')
    assert.equal(await text('.sync-list label:has-text("SILVER 800") small'),'Remove')
    assert.match(await text('.sync-list + .warning'),/SILVER 800/)
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('.card-look').count(),4)
    await click('#on-card button:has-text("Manage")')
    await click('[aria-label="Remove PINE 400"]')
    await click('[aria-label="Undo removal of PINE 400"]')
    assert.ok(await p.isDisabled('#modal button:has-text("Download updated")'))
    await click('[aria-label="Remove SILVER 800"]')
    if(process.env.SCREENSHOTS)await p.screenshot({path:'build/manager-'+browserType.name()+'.png'})
    const [dl]=await Promise.all([p.waitForEvent('download'),click('#modal button:has-text("Download updated")')])
    assert.equal(dl.suggestedFilename(),'HACKMERA.DAT')
    const saved=await readFile(await dl.path())
    const updated=decodeConfig(saved)
    assert.deepEqual(updated.films,[cfg.films[0],cfg.films[1],cfg.films[3]])
    assert.equal(updated.settings.raw,true)
    await connect('#modal button:has-text("Verify updated card")')
    await p.waitForSelector('#toast:has-text("does not match")')
    assert.equal(await p.locator('.card-look').count(),4)
    await writeFile(configPath,saved)
    await connect('#modal button:has-text("Verify updated card")')
    await p.waitForSelector('#modal',{state:'hidden'})
    assert.equal(await p.locator('.card-look').count(),3)
    assert.ok(!await p.isChecked('#raw'))
    await writeFile(configPath,original)
   }
   await click('#connect');await click('#modal button:has-text("Disconnect")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.ok(await p.locator('#installed').evaluate(node=>node.hidden))
   assert.equal(await text('#guide-film-name'),'')
   await click('nav a[href="#films"]')
   assert.ok(await p.isHidden('#builtins'))
   assert.equal(await p.locator('#stock input').count(),0)
   await click('#source');await connect('#modal button:has-text("Latest RAW")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.match(await text('#photo-type'),/RAW/)
   for(const width of [320,390,761,1024]){
    await p.setViewportSize({width,height:790})
    for(const tab of ['films','gallery','camera','install']){
     await click('nav a[href="#'+tab+'"]')
     await p.waitForSelector('#page-'+tab+':visible')
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' '+width)
    }
   }
   if(!process.env.CARD){
    // A card with no simulations must never inherit the previous shortcut.
    await click('#disconnect')
    await p.waitForSelector('#camera-guide',{state:'hidden'})
    await writeFile(join(root,'HACKMERA.DAT'),encodeConfig([],{...defaultSettings(),target:'v008'}))
    await writeFile(join(root,'HACKLOG.TXT'),'Hackmera 0.2.7-dev v008 at 00120000\r\nReady. Films 0. RAW support 1. Startup 0.')
    await connect('#open-once')
    await p.waitForSelector('#guide-no-films:visible')
    assert.ok(await p.isHidden('#guide-film'))
    assert.equal(await text('#guide-film-name'),'')
    assert.ok(await p.isVisible('#guide-pair'))
   }
   assert.deepEqual(errors,[])
   console.log('PASS',browserType.name(),process.env.CARD?'physical read-only card':'synthetic folder','connection, camera guide, JPEG and RAW viewer, settings, sync ZIP, latest RAW, responsive navigation')
  }finally{await browser.close()}
 }
}finally{await service.close();await rm(root,{recursive:true,force:true})}
