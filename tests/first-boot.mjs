// The camera folder is in a disposable Chromium profile. Only the test writes
// files there to simulate copying the ZIP, unplugging and booting the camera.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {cameraFixture} from './camera-fixture.mjs'
import {references} from '../web/reference.js'
import {decodeConfig} from '../web/card.js'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const manifest=JSON.parse(await readFile('web/public/kit/manifest.json'))
const browser=await chromium.launch()
try{
 for(const ref of Object.values(references)){
  const {target}=ref
  const p=await browser.newPage({viewport:{width:1250,height:840}})
  const {put,names}=await cameraFixture(p)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:')))errors.push('Unexpected request outside the app')
  })
  await p.addInitScript(()=>{
   window.showDirectoryPicker=async options=>{
    if(options.id!=='hackmera-drive'||options.mode!=='read'||options.startIn!=='pictures')throw Error('Expected read-only Linux drive access')
    sessionStorage.choices=Number(sessionStorage.choices||0)+1
    return disk()
   }
   window.prompted=0
   window.editPrompts=0
   FileSystemDirectoryHandle.prototype.queryPermission=async function({mode}){
    if(mode==='readwrite')return window.canWrite?'granted':'prompt'
    return window.blocked?'prompt':'granted'
   }
   FileSystemDirectoryHandle.prototype.requestPermission=async function({mode}){
    if(!navigator.userActivation.isActive)throw Error('Unexpected permission prompt')
    if(mode==='readwrite'){
     if(++window.editPrompts===1)return 'denied'
     window.canWrite=true
     return 'granted'
    }
    window.prompted++
    window.blocked=false
    return 'granted'
   }
  })
  const click=s=>p.locator(s).click()
  const wait=s=>p.waitForSelector(s)
  p.setDefaultTimeout(9000)
  await p.goto(base+'/',{waitUntil:'networkidle',timeout:30000})
  const mount=()=>p.evaluate(async()=>{await (await disk()).getDirectoryHandle('DCIM',{create:true})})
  const unplug=()=>p.evaluate(async()=>{await (await disk()).removeEntry('DCIM',{recursive:true})})
  await mount()
  await click('#choose-card')
  await wait('#step-1[aria-current]')
  await click('#manual-sensor')
  await click('#modal button:has-text("'+ref.sensor+'")')
  const [ch]=await Promise.all([p.waitForEvent('filechooser'),click('#base')])
  await ch.setFiles(join('.research/repos',ref.repo,ref.file))
  await click('#confirm')
  await click('#install-zip')
  async function stage(){
   const [dl]=await Promise.all([p.waitForEvent('download'),click('#stage')])
   const files=unzipSync(await readFile(await dl.path()))
   await wait('#startup-status:has-text("automatically")')
   return files
  }
  const install=await stage()
  const update=Object.keys(install).find(k=>k.startsWith('JH_'))
  const hash=decodeConfig(install['HACKMERA.DAT']).hash.toString(16).padStart(8,'0')
  const log='Hackmera '+manifest[target].version+' '+target+' at 002e1698\r\nApplied config '+hash+'.\r\nReady. Films 1. RAW support 1. Startup 1.\r\n'
  assert.deepEqual(await names(),['DCIM'])
  for(const [name,data] of Object.entries(install))await put(name,data)
  if(process.env.SCREENSHOTS)await p.locator('#first-boot').screenshot({path:'build/first-boot-'+target+'.png'})
  if(ref===references.early){
   // A copied ZIP is not a successful installation. Keep the final guide
   // through ejection even when the mount point temporarily becomes empty.
   await unplug()
   await p.waitForSelector('#card-strip',{state:'hidden'})
   assert.ok(await p.isVisible('#step-5[aria-current]'))
   await mount()
   await put('HACKLOG.TXT',log.replace(target,'v012'))
   await wait('#startup-status:has-text("doesn’t match")')
   assert.ok(await p.isHidden('#installed'))
   await put('HACKLOG.TXT',log.replace(hash,'00000000'))
   await p.reload({waitUntil:'networkidle',timeout:30000})
   await wait('#startup-status:has-text("doesn’t match")')
   assert.ok(await p.isHidden('#installed'))
   await p.evaluate(()=>{window.blocked=true})
   await wait('#startup-access:visible')
   assert.equal(await p.evaluate(()=>window.prompted),0)
   await put('HACKLOG.TXT',log)
   await click('#startup-access')
   await wait('#installed:visible')
   assert.equal(await p.evaluate(()=>window.prompted),1)
   assert.ok(await p.isVisible('#cleanup'))
   assert.ok((await names()).includes(update))
  }else{
   // A quick restart between browser checks must also work. Cancelling
   // the watch prevents background navigation until another ZIP is made.
   await click('#startup-stop')
   await put('HACKLOG.TXT',log)
   await p.waitForTimeout(1700)
   assert.ok(await p.isHidden('#installed'))
   await p.evaluate(async name=>{
    const dir=await disk()
    await dir.removeEntry('HACKLOG.TXT')
    await dir.removeEntry(name)
   },update)
   await stage()
   await put('HACKLOG.TXT',log.replace('Ready. Films 1.','Stock mode.'))
   await p.waitForTimeout(1700)
   assert.ok(await p.isHidden('#installed'))
   await click('nav a[href="#films"]')
   await put('HACKLOG.TXT',log)
   await wait('#installed:visible')
   assert.equal(await p.evaluate(()=>window.prompted),0)
   assert.ok(await p.isHidden('#cleanup'))
  }
  assert.equal(await p.evaluate(()=>sessionStorage.choices),'1')
  assert.equal(await p.evaluate(()=>window.editPrompts),0)
  assert.equal(await p.title(),'Overview · Hackmera')
  assert.equal(await p.textContent('nav a[aria-current]'),'Overview')
  assert.equal(await p.evaluate(()=>location.hash),'#install')
  assert.equal(await p.textContent('#installed h1'),'Hackmera detected')
  assert.ok(await p.isVisible('#camera-guide'))
  assert.equal(await p.isVisible('#guide-pair'),target==='v008')
  const films=decodeConfig(install['HACKMERA.DAT']).films
  assert.equal(await p.isVisible('#guide-no-films'),!films.length)
  assert.equal(await p.textContent('#guide-film-name'),films.at(-1)?.name||'')
  assert.equal(await p.evaluate(()=>scrollY),0)
  assert.ok(!(await names()).includes('HMLINK.ID'))
  assert.ok(await p.isHidden('#install-guide')&&await p.isVisible('#disconnect'))
  assert.ok(await p.isVisible('#device-care button:has-text("Link camera")'))
  if(ref===references.early){
   await click('#device-care button:has-text("Link camera")')
   await click('#modal button:has-text("Link this camera")')
   await wait('#toast:has-text("declined")')
   assert.ok(!(await names()).includes('HMLINK.ID')&&(await names()).includes(update))
   await click('#modal button:has-text("Link this camera")')
   await wait('#device-care:has-text("Completed installer removed")')
   assert.ok((await names()).includes('HMLINK.ID')&&!(await names()).includes(update))
   assert.equal(await p.evaluate(()=>sessionStorage.choices),'1')
   await click('#connect')
   await click('#modal button:has-text("Disconnect and forget card")')
   await p.waitForSelector('#installed',{state:'hidden'})
  }else await click('#disconnect')
  await p.reload({waitUntil:'networkidle',timeout:30000})
  assert.ok(await p.isHidden('#first-boot')&&await p.isHidden('#installed'))
  assert.deepEqual(errors,[])
  console.log('PASS',target,'first boot → Overview with a single folder choice, no writes before linking, no false completion')
  await p.close()
 }
}finally{await service.close();await browser.close()}
