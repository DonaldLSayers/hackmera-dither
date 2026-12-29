import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {extract,retroGrain,retroPalettes} from '../web/model.js'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000)
 await page.goto('http://127.0.0.1:'+service.httpServer.address().port+'/#films',{waitUntil:'networkidle',timeout:30000})
 const saved=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('hackmera.1'));return d.films[d.index].look})
 assert.equal(await page.locator('#library .filmrow').count(),9)
 await page.click('#preview-picker button:has-text("Try sample JPEG")')
 await page.waitForSelector('#photo-name:not(:empty)')
 // Distinct colours on screen: a 4-colour palette, before JPEG
 const colours=()=>page.waitForTimeout(400).then(()=>page.locator('#output').evaluate(c=>{
  const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,s=new Set()
  for(let i=0;i<d.length;i+=4)s.add(d[i]<<16|d[i+1]<<8|d[i+2])
  return s.size}))
 // The 800-pixel sample has 5-pixel dots, so chroma pairs can span two dots.
 assert.ok(await colours()<=16)
 assert.deepEqual(await page.locator('.sizes button').allTextContents(),['Fine','Wide','Chunky','8:7'])
 await page.screenshot({path:'build/retro-gb.png'})
 await page.selectOption('#retro-mode','2')
 assert.equal(await page.locator('#retro-palette option').count(),retroPalettes(2).length)
 const icon=()=>page.locator('#activeicon').evaluate(c=>c.toDataURL())
 const before=await icon()
 await page.selectOption('#retro-palette',{label:'Journey'})
 const journeyIcon=await icon();assert.notEqual(journeyIcon,before)
 const journey=retroPalettes(2).findIndex(p=>p.id==='journey')
 assert.equal((await saved()).grain,retroGrain(2,journey))
 assert.ok(await colours()<=16)
 assert.equal(await page.locator('.retro-swatch i').count(),4)
 const [d]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
 assert.equal(extract(new Uint8Array(await readFile(await d.path()))).look.grain,retroGrain(2,journey))
 await page.screenshot({path:'build/retro-dither.png'})
 await page.selectOption('#retro-mode','')
 assert.equal((await saved()).grain,0)
 assert.ok(await page.isVisible('#s-grain'))
 assert.ok(await colours()>1000)
 await page.click('#undo');assert.equal(await icon(),journeyIcon);assert.equal((await saved()).grain,retroGrain(2,journey))
 assert.deepEqual(errors,[])
 console.log('PASS dither modes, palettes, pixel sizes, export, undo and return to film grain')
}finally{await browser.close();await service.close?.();service.httpServer.close()}
