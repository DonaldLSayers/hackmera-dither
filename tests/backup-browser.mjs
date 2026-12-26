// Exercise a large ZIP against the browser's private disk, including cancelled
// saves and a deliberately short file read. No physical camera is involved.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {mkdtemp,writeFile,mkdir,rm,truncate} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const root=await mkdtemp(join(tmpdir(),'hackmera-media-'))
const browser=await chromium.launch()
try{
 const size=129*1024*1024
 await mkdir(join(root,'DCIM'))
 const video=join(root,'DCIM/VID0001.AVI')
 await writeFile(video,'test-video')
 await truncate(video,size)
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 p.on('download',()=>errors.push('Unexpected download'))
 p.on('request',req=>{if(!req.url().startsWith(base+'/')||req.method()!=='GET')errors.push('Unexpected network request')})
 await p.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}})
  window.saveAttempts=0
  window.showSaveFilePicker=async options=>{
   if(options.startIn!=='downloads'||!options.suggestedName.endsWith('.zip'))throw Error('Missing destination')
   if(++saveAttempts===1)throw new DOMException('Cancelled','AbortError')
   const dir=await navigator.storage.getDirectory()
   return window.saved=await dir.getFileHandle('backup.zip',{create:true})
  }
  const stream=File.prototype.stream
  File.prototype.stream=function(){
   if(this.name.endsWith('.AVI')&&saveAttempts===2)return this.slice(0,200).stream()
   return stream.call(this)
  }
 })
 await p.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
 const click=s=>p.locator(s).click()
 const pick=async(s,file)=>{
  const [ch]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
  await ch.setFiles(file)
 }
 await pick('#choose-card',root)
 await click('#manual-sensor')
 await click('#modal button:has-text("SP140A")')
 await click('#next-family')
 await pick('#base',join('.research/repos',references.early.repo,references.early.file))
 await click('#next-base')
 const backup='#install-backup button'
 await click(backup)
 await p.waitForSelector('#install-backup output:has-text("cancelled")')
 assert.ok(await p.isDisabled('#stage'))
 await click(backup)
 await p.waitForSelector('#install-backup output.caution')
 assert.equal(await p.evaluate(async()=>(await saved.getFile()).size),0)
 await click(backup)
 await p.waitForSelector('#install-backup output.success',{timeout:45000})
 const result=await p.evaluate(async()=>{
  const file=await saved.getFile()
  return {length:file.size,name:await file.slice(30,46).text(),footer:await file.slice(-22,-20).text()}
 })
 assert.ok(result.length>size&&result.length<size+1024)
 assert.equal(result.name,'DCIM/VID0001.AVI')
 assert.equal(result.footer,'PK')
 assert.equal(await p.evaluate(()=>saveAttempts),3)
 assert.deepEqual(errors,[])
 console.log('PASS 129 MiB streamed ZIP, cancelled save and interrupted copy, unchanged confirmation and retry')
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
