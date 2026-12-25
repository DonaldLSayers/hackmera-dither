import {chromium} from 'playwright'
import {preview} from 'vite'
import {readFile,mkdir} from 'node:fs/promises'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {extract} from '../web/model.js'
import {hash} from '../web/kit.js'
import {syntheticDNG} from './dng.mjs'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base='http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
const p=await browser.newPage({viewport:{width:1360,height:820}})
p.setDefaultTimeout(4500)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('request',req=>{if(!req.url().startsWith(base)&&!req.url().startsWith('blob:'))errors.push('non-local request')})
const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
const pixels=()=>p.locator('#output').evaluate(e=>{
 const a=e.getContext('2d').getImageData(0,0,800,600).data
 let h=0;for(let i=0;i<a.length;i+=31)h=(Math.imul(h,31)+a[i])>>>0
 return h
})
const nextFrame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
async function pickFile(s,file){
 const [input]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
 await input.setFiles(file)
}
async function download(s){
 const [d]=await Promise.all([p.waitForEvent('download'),click(s)])
 return {name:d.suggestedFilename(),data:await readFile(await d.path())}
}
const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page wider than viewport')
try{
 await mkdir('build',{recursive:true})
 await p.goto(base+'/',{waitUntil:'networkidle'})
 await p.waitForSelector('#step-0:visible')
 await click('.skip')
 await p.waitForSelector('#page-films:visible')
 assert.equal(await p.locator('#library .filmrow').count(),1)
 assert.equal(await text('#name'),'Try-X 400')
 await p.waitForSelector('#photo-name:not(:empty)')
 assert.equal(await p.evaluate(()=>scrollY),0)
 const original=await pixels()
 await click('#before');await nextFrame()
 assert.notEqual(await pixels(),original)
 await click('#before');await nextFrame()
 assert.equal(await pixels(),original)
 await click('#zoom');assert.ok(await p.locator('#photo.zoom').count());await click('#zoom')
 await p.locator('#s-brightness').fill('37');await nextFrame()
 assert.notEqual(await pixels(),original)
 await click('#undo');await nextFrame();assert.equal(await pixels(),original)
 await click('#redo');assert.equal(await p.locator('#s-brightness').inputValue(),'37')
 await click('#advanced');await p.locator('#s-tint').fill('-20')
 await p.selectOption('#category','Colour mixer')
 await click('.mix[aria-label="orange"]')
 await p.locator('#s-orangeLum').fill('13')
 await p.selectOption('#category','Colour')
 await click('#basic');await click('.sizes button:last-child')
 await click('#rename');await p.locator('#modal input[type=text]').fill('Łódź 400')
 await p.locator('.pad').click({position:{x:1,y:1}})
 await click('#modal .primary')
 const png=await download('#export')
 const f=extract(png.data)
 assert.equal(png.name,'Łódź 400.png');assert.equal(f.icon[0],'#ef512c');assert.equal(f.look.size,4);assert.equal(f.look.tint,-20);assert.equal(f.look.orangeLum,13)
 const custom=await pixels()
 await click('#reset');await nextFrame();assert.notEqual(await pixels(),custom)
 await pickFile('#import',{name:png.name,mimeType:'image/png',buffer:png.data})
 await p.waitForSelector('#library > :nth-child(2)')
 await nextFrame();assert.equal(await pixels(),custom)
 await click('#add');await p.locator('#modal input[type=text]').fill('Blank')
 await click('#modal .muted');await click('#modal .primary')
 assert.equal(await text('#name'),'Blank')
 assert.ok(extract((await download('#export')).data).icon.some(Boolean))
 await click('#more');await click('#modal .danger');await click('#modal .danger')
 await click('#library > :first-child .icon')
 await click('#builtins summary');await click('#stock label:nth-child(2) input')
 await pickFile('#open',{name:'PICT0001.DNG',mimeType:'image/x-adobe-dng',buffer:syntheticDNG()})
 await p.waitForSelector('#use-shot:visible')
 await click('#use-shot')
 assert.equal(await text('#name'),'PINE 400')
 assert.equal(await p.locator('#output').evaluate(c=>c.width),960)
 await nextFrame()
 assert.ok(await pixels())
 await click('#source');await click('#modal button:has-text("Use sample photo")')
 await p.waitForSelector('#credit:visible')
 assert.equal(await p.locator('#output').evaluate(c=>c.width),800)
 await click('nav a[href="#camera"]')
 await p.selectOption('#start',{index:1});await click('#raw');await click('#sounds .toggle >> nth=0')
 assert.equal(await p.isChecked('#defer'),true)
 await p.reload({waitUntil:'networkidle'})
 assert.equal(await p.isChecked('#raw'),true);assert.equal(await p.inputValue('#start'),'Photo')
 await pickFile('#logo','web/public/sunset.jpg')
 await p.waitForSelector('#logo-view canvas')
 await pickFile('#animation',['web/public/sunset.jpg','web/public/sunset.jpg'])
 await p.waitForSelector('#clear-animation:visible')
 await click('#send');await p.selectOption('#modal select','v008')
 const card=unzipSync((await download('#modal button:has-text("Download card files")')).data)
 assert.equal(card['HACKMERA.DAT'][8],2)
 assert.equal(card['HACKMERA.DAT'][12],1)
 assert.equal(card['HMINTRO.DAT'].length,51212)
 assert.equal(card['HACK.BIN'].length,65536)
 await click('#modal button:has-text("Done")')
 await click('nav a[href="#install"]')
 await click('#manual');await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await click('#next-family')
 await pickFile('#base',{name:'broken.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(500)})
 await p.waitForSelector('#toast:visible')
 assert.ok(await p.isDisabled('#package'))
 console.log('PASS preview, compare, editor, undo, icons, PNG round trip, settings, animation, card download, invalid installer')
 await p.reload({waitUntil:'networkidle'})
 for(const width of [320,375,390,540,761,830,980,1024,1180,1440,1920]){
  await p.setViewportSize({width,height:844})
  for(const tab of ['films','gallery','camera','install']){
   await click('nav a[href="#'+tab+'"]')
   await p.waitForSelector('#page-'+tab+':visible')
   await fits()
   if(process.env.SCREENSHOTS&&[390,1440].includes(width))await p.screenshot({path:'build/'+tab+width+'.png',fullPage:true})
  }
 }
 console.log('PASS four pages at eleven screen widths')
 if(process.env.REFERENCE&&process.env.PHOTO){
  await p.reload({waitUntil:'networkidle'})
  await click('#manual')
  await pickFile('#check-jpeg',process.env.PHOTO)
  await p.waitForSelector('#family:has-text("SP140A")')
  await click('#original-photo');await click('#next-family')
  await pickFile('#base',process.env.REFERENCE)
  await click('#next-base')
  await p.waitForSelector('#confirm:enabled')
  await click('#confirm')
  assert.ok(await p.isDisabled('#package'))
  const recovery=unzipSync((await download('#recovery')).data)
  const restore=Object.keys(recovery).find(n=>/^JH_/.test(n))
  assert.equal(await hash(recovery[restore]),await hash(await readFile(process.env.REFERENCE)))
  await click('#next-recovery')
  const install=unzipSync((await download('#package')).data)
  const update=Object.keys(install).find(n=>/^JH_/.test(n))
  assert.equal(install[update].length,0x169000)
  assert.equal(parseInt(update.slice(-12,-4),16),install[update].reduce((a,b)=>a+b,0))
  await click('nav a[href="#films"]')
  await pickFile('#open',process.env.PHOTO)
  await p.waitForSelector('#photo-type:has-text("Reference")')
  const rawBefore=await pixels();await click('#before');await nextFrame()
  assert.notEqual(await pixels(),rawBefore)
  console.log('PASS private local JPEG recognition, preview and install / recovery packages')
 }
 assert.deepEqual(errors,[])
} catch(e){
 console.error(errors,await p.locator('#toast').textContent(),await p.url());throw e
} finally{
 await browser.close();await service.close()
}
