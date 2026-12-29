// Reproduce a cached read that looks correct, a write-protected card after
// replacement and a previous config reappearing on the next camera startup.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {cameraFixture} from './camera-fixture.mjs'
import {defaultSettings,encodeConfig,checksum} from '../web/model.js'
import {decodeConfig} from '../web/card.js'
import {originalLibrary,originalFilms} from './library.mjs'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
async function run(platform){
 const p=await browser.newPage()
 await originalLibrary(p)
 const {put,file,names}=await cameraFixture(p,platform)
 const click=s=>p.locator(s).click(),wait=s=>p.waitForSelector(s)
 const write='#modal button:has-text("Write and verify")'
 const close=()=>p.waitForSelector('#modal',{state:'hidden'})
 const errors=[]
 p.setDefaultTimeout(11000)
 p.on('pageerror',e=>errors.push(e.message))
 const screenshot=async stage=>{
  if(process.env.SCREENSHOTS&&platform==='Linux')await p.screenshot({path:'build/sync-'+stage+'.png'})
 }
 try{
  const original=encodeConfig(originalFilms(),{...defaultSettings(),stock:Array(12).fill(true),target:'v008'})
  const hm=Buffer.alloc(28)
  hm.write('HMS1');hm.set(original.slice(4,8),8);hm.writeUInt32LE(8,12)
  hm.set([0,0,1,1,31,0,1],20);hm.writeUInt32LE(checksum(hm.subarray(8)),4)
  const module=await readFile('web/public/kit/v008.arm')
  const release=JSON.parse(await readFile('web/public/kit/manifest.json')).v008.version
  const boot=data=>'Hackmera '+release+' v008 at 00120000\r\nApplied config '+decodeConfig(data).hash.toString(16).padStart(8,'0')+'.\r\nReady. Films 1.'
  const config='HACKMERA.DAT'
  await p.goto(base+'/#install',{waitUntil:'networkidle',timeout:30000})
  await put('DCIM/PICT0001.jpg','test');await put(config,original);await put('HMST0.DAT',hm)
  await put('HACK.BIN',module);await put('HACKLOG.TXT',boot(original))
  await click('#link-camera');await click('#modal button:has-text("Choose camera drive")')
  await wait('#device-care:has-text("Up to date")')
  const files=await names()
  // A newer camera preference turned RAW on. The unmodified base file
  // already says off. A real write must supersede the newer preference.
  await click('nav a[href="#camera"]')
  assert.ok(await p.isChecked('#raw'))
  await click('#raw');await click('#send')
  assert.match(await p.textContent('.sync-changes'),/RAW \+ JPEGOn → Off/)
  await click(write);await close()
  const first=await file(config)
  assert.equal(decodeConfig(first,[hm]).settings.raw,false)
  assert.notEqual(decodeConfig(first).hash,decodeConfig(original).hash)
  await wait('#mirror-text:has-text("Waiting")')
  await click('#send');await click(write);await close()
  assert.ok(first.equals(await file(config)))
  assert.doesNotMatch(await p.textContent('#toast'),/already synced|already loaded/i)
  await put('HACKLOG.TXT',boot(first))
  await wait('#toast:has-text("Sync confirmed")')

  await click('nav a[href="#films"]')
  await click('#builtins summary')
  const warm='#stock label:nth-child(2) input',mirror='#settings-stock label:nth-child(2) input'
  await click(warm)
  assert.ok(await p.isHidden('#toast'))
  await click('nav a[href="#camera"]')
  await click('#settings-filters summary')
  assert.ok(await p.locator('#settings-stock input').first().isDisabled())
  if(process.env.SCREENSHOTS&&platform==='Linux')await p.screenshot({path:'build/playback/filters.png',fullPage:true})
  assert.ok(!await p.isChecked(mirror))
  assert.equal(await p.textContent('#settings-stock-count'),'11 / 12')
  await click(mirror)
  assert.ok(await p.isChecked(warm))
  await click(mirror)
  await click('nav a[href="#films"]')
  assert.equal(await p.textContent('#stock-count'),'11 / 12')
  const toggle='#library .filmrow button.icon'
  await click(toggle);assert.equal(await p.getAttribute(toggle,'aria-pressed'),'false')
  await click(toggle);assert.equal(await p.getAttribute(toggle,'aria-pressed'),'true')
  await p.locator('#s-brightness').fill('37')
  await click('nav a[href="#camera"]')
  await click('#raw')
  await click('#send');await click(write);await close()
  assert.doesNotMatch(await p.textContent('#device-care'),/Sync confirmed/)
  const next=await file(config)
  assert.equal(decodeConfig(next).settings.stock[1],false)
  assert.equal(decodeConfig(next).settings.raw,true)
  assert.equal(decodeConfig(next).films[0].look.brightness,37)
  // Simulate FAT reverting the directory entry after an apparently
  // successful transfer. A page refresh must not lose the expected hash.
  await put(config,first)
  if(platform!=='Windows')await p.reload({waitUntil:'networkidle',timeout:30000})
  // On Windows exercise a fast reconnect between polls with no change to
  // the cached boot message or timestamp. Only the settings file reverted.
  await wait('#card-strip:has-text("Check sync")')
  assert.ok(await p.isChecked('#raw'),'requested RAW survives rollback')
  assert.ok(first.equals(await file(config)),'no implicit retry')
  await click('nav a[href="#install"]')
  await wait('#device-care:has-text("camera kept the previous settings")')
  assert.doesNotMatch(await p.innerText('#device-care'),/camera loaded these settings/)
  await screenshot('mismatch')
  await click('#device-care button:has-text("Review sync")')
  await click(write);await close()
  assert.ok(next.equals(await file(config)))
  await put('HACKLOG.TXT',boot(next))
  await wait('#device-care:has-text("Sync confirmed")')
  await screenshot('confirmed')

  // The data read-back is correct but the drive has just become read-only.
  await p.evaluate(()=>{
   const create=FileSystemFileHandle.prototype.createWritable
   let writes=0
   FileSystemFileHandle.prototype.createWritable=async function(opts){
    if(this.name==='HACKMERA.DAT'&&++writes===2)throw new DOMException('Drive became read-only','NoModificationAllowedError')
    return create.call(this,opts)
   }
  })
  await click('nav a[href="#camera"]');await click('#raw');await click('#send');await click(write)
  await wait('#modal [role="alert"]:has-text("read-only")')
  await screenshot('read-only')
  for(const width of [320,390,1250]){
   await p.setViewportSize({width,height:700})
   assert.ok(await p.locator('#modal').evaluate(node=>node.scrollWidth<=node.clientWidth+1))
   await p.locator(write).click({trial:true})
  }
  assert.ok(await p.isVisible('#modal'))
  assert.ok(!(await p.isChecked('#raw')))
  assert.ok(module.equals(await file('HACK.BIN')))
  assert.equal((await file('DCIM/PICT0001.jpg')).toString(),'test')
  assert.deepEqual(await names(),files)
  assert.deepEqual(errors,[])
  console.log('PASS simulated',platform,'camera override reset, simulation re-enable, lost transfer, retry, startup confirmation and read-only detection')
 }catch(e){
  console.error(errors,await p.textContent('#toast'),await p.textContent('#mirror-text'),await p.textContent('#device-care'))
  throw e
 }finally{await p.close()}
}
try{
 for(const platform of ['Linux','Windows','macOS'])await run(platform)
}finally{await service.close();await browser.close()}
