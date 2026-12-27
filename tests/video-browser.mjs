import {chromium} from 'playwright'
import {preview} from 'vite'
import {mkdtemp,copyFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {aviFixture} from './avi-fixtures.mjs'

const source=process.env.LOCAL_CLIP
if(source&&process.env.SITE_URL)throw Error('Use camera clips on localhost only.')
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const root=await mkdtemp(join(tmpdir(),'hackmera-video-'))
const browser=await chromium.launch()
try{
 const folder=join(root,'DCIM')
 await mkdir(folder)
 const file=join(folder,'MOVI0005.avi')
 if(source)await copyFile(source,file)
 else await writeFile(file,aviFixture())
 await writeFile(join(folder,'MOVI0001.avi'),Buffer.from('RIFF'))
 const p=await browser.newPage({viewport:{width:1366,height:768}})
 p.setDefaultTimeout(7500)
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 if(source)await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
 await p.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}})
  window.drawn=0
  const draw=CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage=function(...args){
   if(this.canvas.closest('.movie-screen'))window.drawn++
   return draw.apply(this,args)
  }
  window.audioPackets=0
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){window.audioPackets++;return start.apply(this,args)}
  window.closedAudio=0
  const close=AudioContext.prototype.close
  AudioContext.prototype.close=function(){window.closedAudio++;return close.call(this)}
 })
 const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
 await p.goto(base+'/#gallery',{waitUntil:'networkidle',timeout:30000})
 const [dialog]=await Promise.all([p.waitForEvent('filechooser'),click('#gallery-open')])
 await dialog.setFiles(root)
 await p.waitForSelector('#grid .tile canvas')
 assert.equal(await p.getAttribute('#video-tab','aria-pressed'),'true')
 assert.match(await text('#video-tab'),/Videos · 2/)
 assert.match(await text('#grid .tile:first-child'),/0:04/)
 await click('#timeline-view')
 await p.waitForSelector('#grid .tile canvas')
 assert.match(await text('#timeline-status'),/2 videos/)
 assert.match(await text('.day-heading'),/File modified/)
 await click('#grid-view')
 await click('#grid .tile:first-child')
 await p.waitForSelector('.movie-screen canvas')
 assert.equal(await p.getByRole('button',{name:'Rotate 90° clockwise'}).count(),0)
 assert.match(await text('.metadata'),/Motion JPEG.*Mono · 16 kHz/)
 if(source)assert.match(await text('.metadata'),/4.07 s.*1440 × 1080/)
 const seek='.movie-controls input'
 await click('.movie-start')
 await p.waitForFunction(()=>Number(document.querySelector('.movie-controls input').value)>0.6)
 await click('.movie-toggle')
 assert.ok(await p.evaluate(()=>window.audioPackets>0))
 await click('.movie-mute')
 assert.equal(await p.getAttribute('.movie-mute','aria-label'),'Unmute')
 await p.fill(seek,'2.5')
 await p.locator(seek).press('ArrowRight')
 assert.equal(await p.locator(seek).inputValue(),'2.51')
 await click('.movie-toggle')
 await p.waitForSelector('.movie-start:visible')
 if(source)assert.ok(await p.evaluate(()=>window.drawn>10),'recording advances across distinct frames')
 assert.match(await text('.movie-time'),/0:04 \/ 0:04/)
 for(const width of [320,390,768,1024,1366]){
  await p.setViewportSize({width,height:720})
  assert.ok(await p.locator('.movie-controls').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1),String(width))
 }
 if(process.env.SCREENSHOTS&&!source)await p.screenshot({path:'build/playback/video.png'})
 await click('.movie-start')
 await click('button[aria-label="Next video"]')
 await p.waitForSelector('.video-frame:has-text("Video unavailable")')
 assert.equal(await p.evaluate(()=>window.closedAudio),1)
 assert.ok(await p.isVisible('.photo-buttons button:has-text("Download original")'))
 await click('button[aria-label="Close video"]')
 await click('#jpeg-tab')
 await p.waitForSelector('#media-empty:visible')
 await click('#video-tab')
 await p.waitForSelector('#grid .tile canvas')
 assert.deepEqual(errors,[])
 console.log('PASS',source?'local clip':'test clip','thumbnail, playback clock, audio scheduling, pause, seek, mute, completion, sizes, close, invalid clip and timeline')
}finally{
 await browser.close()
 await new Promise(resolve=>service.httpServer.close(resolve))
 await rm(root,{recursive:true,force:true})
}
