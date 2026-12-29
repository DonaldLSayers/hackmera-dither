import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {controls,defaultLook,colours,extract} from '../web/model.js'
import {syntheticDNG} from './dng.mjs'
import {originalLibrary} from './library.mjs'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:1366,height:768}})
 await originalLibrary(page)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(5000)
 await page.goto(base+'/#films',{waitUntil:'networkidle',timeout:30000})
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#preview-picker button:has-text("Choose RAW file")')])
 assert.equal(await picker.element().getAttribute('accept'),'.dng,.r10,.rf16,.raw,.bin')
 await picker.setFiles({name:'TEST.DNG',mimeType:'image/x-adobe-dng',buffer:syntheticDNG()})
 await page.waitForSelector('#photo-name:not(:empty)')
 assert.ok(await page.isHidden('#credit'))
 assert.ok(await page.evaluate(()=>!performance.getEntriesByType('resource').some(r=>r.name.endsWith('/sunset.jpg'))))
 const click=selector=>page.locator(selector).click()
 const neutral=defaultLook(),tested=new Set()
 const saved=()=>page.evaluate(()=>{
  const data=JSON.parse(localStorage.getItem('hackmera.1'))
  return data.films[data.index].look
 })
 const original=await saved()
 await click('#before')
 await page.waitForSelector('#original:visible')
 await click('#reset-contrast')
 await page.waitForSelector('#original',{state:'hidden'})
 assert.deepEqual(await saved(),{...original,contrast:0})
 await click('#undo')
 assert.deepEqual(await saved(),original)
 await click('#redo')
 assert.deepEqual(await saved(),{...original,contrast:0})
 await click('#reset-size')
 assert.deepEqual(await saved(),{...original,contrast:0,size:1})
 await click('#undo')
 assert.equal(await page.getAttribute('.sizes button:nth-child(2)','aria-pressed'),'true')
 const field=page.getByRole('spinbutton',{name:'Brightness value'})
 await field.fill('-15');await field.press('Enter')
 assert.equal((await saved()).brightness,-15)
 await field.fill('12');await field.press('Escape')
 assert.equal(await field.inputValue(),'-15')
 assert.equal((await saved()).brightness,-15)
 await click('#reset')
 assert.deepEqual(await saved(),neutral)
 assert.ok(await page.isDisabled('#reset'))
 await click('#undo')
 assert.equal((await saved()).brightness,-15)
 await click('#redo')
 async function exercise(){
  for(const id of await page.locator('#adjust input[type=range]').evaluateAll(nodes=>nodes.map(el=>el.id))){
   const key=id.slice(2),reset='#reset-'+key
   const target=key!=='grain'&&controls[key][1]<0?-5:5 // negative grain is a dither mode, not on the slider
   assert.ok(await page.isDisabled(reset),key)
   assert.match(await page.getAttribute(reset,'aria-label'),/^Reset .+ to /)
   await page.locator('#'+id).fill(String(target))
   assert.deepEqual(await saved(),{...neutral,[key]:target},key)
   await click(reset)
   assert.ok(await page.isDisabled(reset))
   assert.equal(await page.inputValue('#'+id),String(neutral[key]))
   assert.deepEqual(await saved(),neutral,key)
   tested.add(key)
  }
 }
 await exercise()
 await click('#advanced')
 for(const category of ['Colour','Light & curve','Detail','Split toning','Colour mixer']){
  await page.selectOption('#category',category)
  if(category==='Colour mixer'){
   for(const c of colours){
    await click('#mix-'+c)
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mix-'+c)
    await exercise()
   }
  }else await exercise()
 }
 assert.deepEqual([...tested].sort(),Object.keys(controls).filter(k=>k!=='size').sort())
 await page.reload({waitUntil:'networkidle',timeout:30000})
 const [png]=await Promise.all([page.waitForEvent('download'),click('#export')])
 assert.deepEqual(extract(await readFile(await png.path())).look,neutral)
 for(const [width,height] of [[1366,768],[1024,600],[768,570],[390,715],[320,550]]){
  await page.setViewportSize({width,height})
  const range=page.locator('#s-brightness')
  await range.press('ArrowRight')
  assert.equal((await saved()).brightness,1)
  await click('#reset-brightness')
  await range.press('Control+z')
  assert.equal((await saved()).brightness,1)
  await range.press('Control+Shift+z')
  assert.deepEqual(await saved(),neutral)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1))
  assert.ok(await page.evaluate(()=>document.querySelector('.editor').scrollWidth<=document.querySelector('.editor').clientWidth+1))
 }
 assert.deepEqual(errors,[])
 console.log('PASS',tested.size,'sliders, grain size, isolated resets, undo/redo, typing, live comparison, all mixer channels, keyboard and PNG')
}finally{await service.close();await browser.close()}
