import {chromium} from 'playwright'
import {preview} from 'vite'
import {readFile,mkdir} from 'node:fs/promises'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {extract} from '../web/model.js'
import {hash} from '../web/kit.js'
import {references} from '../web/reference.js'
import {syntheticDNG} from './dng.mjs'
import {originalLibrary} from './library.mjs'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
if(process.env.SITE_URL&&(process.env.PHOTO||process.env.REFERENCE))throw Error('Use only fixtures on the published site.')
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
const p=await browser.newPage({viewport:{width:1360,height:820}})
await originalLibrary(p)
p.setDefaultTimeout(4500)
const errors=[]
let mockedDownload=null
p.on('pageerror',e=>errors.push(e.message))
p.on('request',req=>{
 if(req.url()===mockedDownload&&req.method()==='GET'&&!req.postData())return
 if(!req.url().startsWith(base)&&!req.url().startsWith('blob:'))errors.push('non-local request')
})
const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
const pixels=()=>p.locator('#output').evaluate(e=>{
 const a=e.getContext('2d').getImageData(0,0,800,600).data
 let h=0;for(let i=0;i<a.length;i+=31)h=(Math.imul(h,31)+a[i])>>>0
 return h
})
const nextFrame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
async function checkRawSize(width,recorded=true){
 await nextFrame()
 const height=width*3/4
 assert.deepEqual(await p.locator('#output').evaluate(c=>[c.width,c.height]),[width,height])
 assert.equal(await text('#photo-type'),'RAW · '+width+' × '+height+(recorded?' · as shot':''))
 assert.equal(await p.locator('#preview-caption select, #preview-caption button').count(),0)
}
async function pickFile(s,file){
 const [input]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
 await input.setFiles(file)
}
async function download(s){
 const [d]=await Promise.all([p.waitForEvent('download'),click(s)])
 return {name:d.suggestedFilename(),data:await readFile(await d.path())}
}
const editedJPEG=async()=>Buffer.from(await p.locator('#output').evaluate(c=>c.toDataURL('image/jpeg',.98).split(',')[1]),'base64')
const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page wider than viewport')
try{
 await mkdir('build',{recursive:true})
 await p.goto(base+'/',{waitUntil:'networkidle'})
 await p.waitForSelector('#step-0:visible')
 const risk=p.locator('#install-risk')
 assert.match(await risk.innerText(),/can brick your Charmera.*three cameras, all with the same hardware version.*SP140A.*v008.*OV9732.*v012.*simulated.*Even on the tested hardware.*permanently.*one camera/s)
 await click('nav a[href="#films"]')
 await p.waitForSelector('#page-films:visible')
 assert.equal(await p.locator('#library .filmrow').count(),1)
 assert.equal(await text('#name'),'Try-X 400')
 assert.ok(await p.isVisible('#photo #preview-picker'))
 assert.ok(await p.isHidden('#modal')&&await p.isHidden('#output')&&await p.isHidden('#credit'))
 assert.ok(await p.isHidden('#preview-tools')&&await p.isHidden('#preview-stats'))
 assert.doesNotMatch(await text('body'),/webcam|freeze frame|stop camera|USB shot|90 seconds|Open photo|over USB/i)
 const choices=['Choose RAW file','Latest RAW from card','Try sample JPEG']
 assert.deepEqual(await p.locator('#preview-picker button').allTextContents(),choices)
 assert.ok(await p.isVisible('#preview-help'))
 const guide=await text('#preview-help')
 assert.match(guide,/Date & Time.*Set Date.*Photo Format.*8\/17.*shutter.*RAW \+ JPG.*older versions.*ON.*\.DNG.*RAW/s)
 await pickFile('#preview-picker button:has-text("Choose RAW file")','web/public/sunset.jpg')
 await p.waitForSelector('#toast:has-text("Choose a Charmera RAW")')
 assert.ok(await p.isVisible('#preview-picker')&&await p.isHidden('#output'))
 assert.ok(await p.evaluate(()=>!performance.getEntriesByType('resource').some(r=>/sunset\.jpg|film\.wasm/.test(r.name))))
 await click('#preview-picker button:has-text("Try sample JPEG")')
 await p.waitForSelector('#photo-name:not(:empty)')
 await nextFrame()
 assert.ok(await p.isHidden('#preview-picker')&&await p.isVisible('#output')&&await p.isVisible('#credit'))
 await click('#source')
 assert.equal(await text('#modal-title'),'Preview source')
 assert.ok(await p.isHidden('#preview-help'))
 assert.deepEqual(await p.locator('#modal .source-options button').allTextContents(),choices)
 assert.equal(await text('#modal .raw-help'),guide)
 assert.doesNotMatch(await text('#modal'),/webcam|USB shot|90 seconds|Open photo/i)
 await p.keyboard.press('Escape')
 assert.ok(await p.isVisible('#output')&&await p.isHidden('#modal'))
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
 assert.equal(await text('.icon-preview strong'),'LODZ 400')
 await p.locator('.pad').click({position:{x:1,y:1}})
 await click('#modal button:has-text("Clear")')
 await click('[aria-label="Undo icon edit"]')
 await click('[aria-label="Redo icon edit"]')
 await click('[aria-label="Undo icon edit"]')
 await p.locator('.pad').press('ArrowRight')
 await p.locator('.pad').press('Space')
 await click('#modal .primary')
 const png=await download('#export')
 const f=extract(png.data)
 assert.equal(png.name,'Łódź 400.png');assert.equal(f.icon[0],'#ef512c');assert.equal(f.icon[1],'#ef512c')
 assert.equal(f.look.size,4);assert.equal(f.look.tint,-20);assert.equal(f.look.orangeLum,13)
 const custom=await pixels()
 assert.ok(await p.getByRole('button',{name:'Download JPEG',exact:true}).isVisible())
 const edited=await editedJPEG()
 const rotate=p.getByRole('button',{name:'Rotate 90° clockwise'})
 const angle=()=>p.locator('#output').evaluate(c=>c.style.transform)
 await rotate.click()
 assert.equal(await angle(),'rotate(90deg)')
 assert.equal(await pixels(),custom)
 await click('#before');await nextFrame()
 const before=await pixels()
 assert.notEqual(before,custom)
 await click('#zoom')
 assert.deepEqual(await p.locator('#output').evaluate(c=>{
  const b=c.getBoundingClientRect()
  return [b.width,b.height]
 }),[600,800])
 const photo=await download('#save-photo')
 assert.equal(photo.name,'Sunset - Łódź 400.jpg')
 assert.equal(photo.data.readUInt16BE(),0xffd8)
 assert.ok(photo.data.equals(edited),'Download should use the entire edited photo during comparison')
 assert.equal(await pixels(),before)
 assert.ok(await p.isVisible('#photo.zoom #original'))
 for(const degrees of [180,270,0,90]){
  await rotate.click()
  assert.equal(await angle(),'rotate('+degrees+'deg)')
 }
 await click('#zoom');await click('#before');await nextFrame()
 await click('#reset');await nextFrame();assert.notEqual(await pixels(),custom)
 assert.equal(await angle(),'rotate(90deg)')
 await pickFile('#import',{name:png.name,mimeType:'image/png',buffer:png.data})
 await p.waitForSelector('#library > :nth-child(2)')
 await nextFrame();assert.equal(await pixels(),custom)
 await click('#add');await p.locator('#modal input[type=text]').fill('Blank')
 await click('#modal .muted');await click('#modal .primary')
 assert.equal(await text('#name'),'Blank')
 const one=await download('#export')
 assert.equal(one.name,'Blank.png')
 assert.equal(extract(one.data).name,'Blank')
 assert.ok(extract(one.data).icon.some(Boolean))
 await click('#more');await click('#modal .danger');await click('#modal .danger')
 await click('#library > :first-child .icon')
 assert.ok(await p.isHidden('#builtins'))
 assert.equal(await p.locator('#stock input').count(),0)
 await click('#source')
 await pickFile('#modal button:has-text("Choose RAW file")',{name:'PICT0001.DNG',mimeType:'image/x-adobe-dng',buffer:syntheticDNG()})
 await p.waitForSelector('#use-shot:visible')
 await click('#use-shot')
 assert.equal(await text('#name'),'PINE 400')
 await checkRawSize(960)
 assert.equal(await angle(),'rotate(0deg)')
 const recorded=await pixels()
 assert.ok(recorded)
 await p.evaluate(()=>{
  const dataTransfer=new DataTransfer()
  dataTransfer.items.add(new File(['jpeg'],'Photo.jpg',{type:'image/jpeg'}))
  window.dispatchEvent(new DragEvent('drop',{dataTransfer}))
 })
 await p.waitForSelector('#toast:has-text("Choose a Charmera RAW")')
 assert.equal(await text('#photo-name'),'PICT0001.DNG')
 assert.equal(await pixels(),recorded)
 await click('#source')
 await pickFile('#modal button:has-text("Choose RAW file")',{name:'STANDARD.DNG',mimeType:'image/x-adobe-dng',buffer:syntheticDNG(800)})
 await p.waitForSelector('#photo-name:has-text("STANDARD.DNG")')
 await checkRawSize(800)
 assert.notEqual(await pixels(),recorded)
 assert.equal(await p.isChecked('#detail'),true)
 assert.equal(await p.isChecked('#raw'),false)
 const plain=syntheticDNG()
 plain[plain.indexOf('Hackmera2/')]=0
 await click('#source')
 await pickFile('#modal button:has-text("Choose RAW file")',{name:'PLAIN.DNG',mimeType:'image/x-adobe-dng',buffer:plain})
 await p.waitForSelector('#photo-name:has-text("PLAIN.DNG")')
 await checkRawSize(960,false)
 assert.equal(await pixels(),recorded)
 await click('#source');await click('#modal button:has-text("Try sample JPEG")')
 await p.waitForSelector('#credit:visible')
 assert.equal(await text('#photo-type'),'Sample JPEG · 4:3')
 assert.equal(await p.locator('#output').evaluate(c=>c.width),800)
 await click('nav a[href="#camera"]')
 await click('#detail')
 await p.selectOption('#start',{index:1});await click('#raw');await click('#sounds .toggle >> nth=0')
 assert.equal(await p.isChecked('#defer'),true)
 await p.reload({waitUntil:'networkidle'})
 assert.equal(await p.isChecked('#raw'),true);assert.equal(await p.inputValue('#start'),'Photo')
 assert.equal(await p.isChecked('#detail'),false)
 await click('nav a[href="#films"]')
 await pickFile('#preview-picker button:has-text("Choose RAW file")',{name:'REDUCED.DNG',mimeType:'image/x-adobe-dng',buffer:plain})
 await p.waitForSelector('#photo-name:has-text("REDUCED.DNG")')
 await checkRawSize(800,false)
 await click('#source')
 await pickFile('#modal button:has-text("Choose RAW file")',{name:'DETAIL.DNG',mimeType:'image/x-adobe-dng',buffer:syntheticDNG()})
 await p.waitForSelector('#photo-name:has-text("DETAIL.DNG")')
 await checkRawSize(960)
 assert.equal(await p.isChecked('#detail'),false)
 // Download in the same frame as the edit, before the next preview repaint.
 const previous=await pixels()
 const [jpeg]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>{
  const slider=document.querySelector('#s-brightness')
  slider.value='-57'
  slider.dispatchEvent(new Event('input',{bubbles:true}))
  document.querySelector('#save-photo').click()
 })])
 await nextFrame()
 assert.notEqual(await pixels(),previous)
 assert.equal(jpeg.suggestedFilename(),'DETAIL - PINE 400.jpg')
 assert.ok((await readFile(await jpeg.path())).equals(await editedJPEG()),'960 × 720 JPEG missed the last edit')
 await rotate.click()
 for(const [width,height] of [[320,550],[376,715],[390,715],[761,570],[1111,500],[1360,820]]){
  await p.setViewportSize({width,height})
  assert.ok(await p.locator('#preview-tools').evaluate(bar=>{
   const b=bar.querySelector('#save-photo').getBoundingClientRect()
   return bar.scrollWidth<=bar.clientWidth+1&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight
  }),'JPEG button clipped at '+width)
  assert.ok(await p.locator('#output').evaluate(c=>{
   const r=c.getBoundingClientRect(),frame=document.querySelector('#photo').getBoundingClientRect()
   const workspace=document.querySelector('.film-workspace').getBoundingClientRect()
   return Math.abs(r.width-r.height*.75)<1&&Math.abs(frame.width-r.width)<1&&Math.abs(frame.height-r.height)<1
    &&r.bottom<=(workspace.height?workspace.bottom:innerHeight)+1
  }),'Portrait preview cropped at '+width)
 }
 await click('nav a[href="#camera"]')
 assert.equal(await text('nav a[href="#camera"]'),'Settings')
 assert.equal(await p.locator('#animation,#logo,#startup-heading').count(),0)
 await click('#send')
 assert.ok(await p.isVisible('#modal button:has-text("Connect camera")'))
 assert.ok(await p.isHidden('#modal button:has-text("Download card files")'))
 await click('#modal button:has-text("Prepare card files manually")')
 assert.ok(await p.isDisabled('#modal button:has-text("Download card files")'))
 await p.selectOption('#modal select','v008')
 const card=unzipSync((await download('#modal button:has-text("Download card files")')).data)
 assert.equal(card['HACKMERA.DAT'][8],2)
 assert.equal(card['HACKMERA.DAT'][12],1)
 assert.ok(!('HMINTRO.DAT' in card))
 assert.equal(card['HACK.BIN'].length,65536)
 await click('#modal button:has-text("Done")')
 await click('nav a[href="#install"]')
 await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await pickFile('#base',{name:'broken.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(500)})
 await p.waitForSelector('#build-id.caution:visible')
 assert.ok(await p.isDisabled('#stage'))
 console.log('PASS preview, rotation, compare, edited JPEG downloads, editor, undo, icons, PNG round trip, settings, card download, invalid installer')
 await p.reload({waitUntil:'networkidle'})
 const widths=[320,375,390,540,761,830,980,1024,1180,1280,1360,1440,1920]
 for(const width of widths){
  const height=width===1024?600:width===1440?768:844
  await p.setViewportSize({width,height})
  for(const tab of ['films','gallery','camera','restore','install']){
   await click('nav a[href="#'+tab+'"]')
   await p.waitForSelector('#page-'+tab+':visible')
   await fits()
   if(tab==='install'){
    assert.ok(await risk.evaluate(node=>{
     const r=node.getBoundingClientRect(),guide=node.parentElement.getBoundingClientRect()
     const step=document.querySelector('#step-0').getBoundingClientRect()
     return r.width>0&&r.width>=guide.width-1&&r.top>=0&&r.bottom<=Math.min(innerHeight,step.top)
    }),'Installation warning must be visible above step 1 at '+width)
   }
   if(tab==='films'){
    assert.ok(await p.locator('.heading h1').evaluate(node=>node.clientHeight<=38),'Library title wraps at '+width)
    assert.ok(await p.locator('#photo').evaluate(area=>{
     const b=area.getBoundingClientRect()
     return [...area.querySelectorAll('button')].every(node=>{
      const r=node.getBoundingClientRect()
      return r.top>=b.top&&r.bottom<=b.bottom&&r.x>=b.x&&r.right<=b.right
     })
    }),'Preview picker clipped at '+width)
    if(process.env.SCREENSHOTS)await p.screenshot({path:'build/picker-'+width+'.png'})
    if(width<=760)await p.locator('.film-workspace').evaluate(node=>node.scrollTop=node.scrollHeight)
    for(const id of ['#export','#sync']){
     assert.ok(await p.locator(id).evaluate(node=>{
      const b=node.getBoundingClientRect()
      return b.top>=0&&b.bottom<=innerHeight+1&&node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
     }),id+' is offscreen at '+width)
    }
    assert.ok(await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'Film simulations overflows at '+width)
   }
   if(process.env.SCREENSHOTS&&[390,1440].includes(width))await p.screenshot({path:'build/'+tab+width+'.png',fullPage:true})
  }
 }
 console.log('PASS five pages at',widths.length,'screen widths')
 if(process.env.REFERENCE&&process.env.PHOTO){
  await p.reload({waitUntil:'networkidle'})
  await pickFile('#check-jpeg',process.env.PHOTO)
  await p.waitForSelector('#family:has-text("SP140A")')
  assert.ok(await p.isDisabled('#get-reference'))
  assert.ok(await p.locator('#original-photo').evaluate(input=>input.required&&!input.checked))
  assert.equal((await text('#original-label')).trim(),'I took this photo on this camera with the original Kodak software.')
  await click('#photo-reminder')
  assert.ok(await p.locator('#original-photo').evaluate(input=>document.activeElement===input))
  await p.keyboard.press('Space')
  assert.ok(await p.isChecked('#original-photo'))
  assert.ok(await p.isHidden('#photo-reminder'))
  assert.ok(await p.isEnabled('#get-reference'))
  await pickFile('#base',process.env.REFERENCE)
  await p.waitForSelector('#confirm:enabled')
  assert.ok(await p.isDisabled('#stage'))
  await click('#confirm')
  await click('nav a[href="#restore"]')
  await pickFile('#restore-jpeg',process.env.PHOTO)
  await p.waitForSelector('#restore-family:has-text("SP140A")')
  assert.ok(await p.isDisabled('#restore-download'))
  await click('#restore-confirm')
  await click('#restore-ready')
  const reference=await readFile(process.env.REFERENCE)
  const {repo,revision,file}=references.early
  mockedDownload='https://raw.githubusercontent.com/the-dumping-grounds/'+repo+'/'+revision+'/'+file
  await p.route(mockedDownload,r=>r.fulfill({body:reference,headers:{'access-control-allow-origin':'*'}}))
  const recovery=unzipSync((await download('#restore-download')).data)
  assert.equal(await hash(recovery['JH_5408202505201029_0852C329.bin']),await hash(reference))
  await click('nav a[href="#install"]')
  const install=unzipSync((await download('#stage')).data)
  const updates=Object.keys(install).filter(n=>n.startsWith('JH_'))
  assert.equal(updates.length,1)
  assert.equal(install[updates[0]].length,0x169000)
  assert.ok(!('HMXFER.DAT' in install))
  assert.equal(await p.textContent('#step-count'),'Step 6 of 6')
  await click('#original-statement')
  assert.ok(await p.isVisible('#photo-reminder'))
  assert.equal(await p.textContent('#step-count'),'Step 2 of 6')
  assert.ok(await p.isDisabled('#stage'))
  assert.ok(await p.isDisabled('#get-reference'))
  await click('nav a[href="#films"]')
  await pickFile('#preview-picker button:has-text("Choose RAW file")',process.env.PHOTO)
  await p.waitForSelector('#toast:has-text("Choose a Charmera RAW")')
  assert.ok(await p.isVisible('#preview-picker'))
  console.log('PASS private local JPEG recognition, RAW-only preview and install / recovery packages')
 }
 assert.deepEqual(errors,[])
} catch(e){
 console.error(errors,await p.locator('#toast').textContent(),await p.url());throw e
} finally{
 await browser.close();await service.close()
}
