// The UI and file writes run in real Chromium. Only permission responses,
// platform labels, startup logs and faults are simulated on a disposable disk.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {encodeConfig,starters,defaultSettings} from '../web/model.js'
import {decodeConfig} from '../web/card.js'
import {installerName} from '../web/kit.js'
import {cameraFixture} from './camera-fixture.mjs'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const manifest=JSON.parse(await readFile('web/public/kit/manifest.json'))
const browser=await chromium.launch()
try{
 for(const [platform,ref] of [['Windows',references.early],['macOS',references.late],['Linux',references.early]]){
  const reinstall=platform==='Linux'
  const {target,sensor}=ref
  const p=await browser.newPage({viewport:{width:1250,height:840}})
  p.setDefaultTimeout(10500)
  const {put,file,names}=await cameraFixture(p,platform)
  const click=s=>p.locator(s).click(),wait=s=>p.waitForSelector(s)
  const errors=[]
  const firmware=await readFile(join('.research/repos',ref.repo,ref.file))
  const url='https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file
  const module=await readFile('web/public/kit/'+target+'.arm')
  const oldLog='Hackmera 0.2.3-dev '+target+' at 00120000\r\nReady. Films 1.'
  const previous=Buffer.from(encodeConfig(starters(),{...defaultSettings(),target}))
  const media={'DCIM/PICT0001.jpg':'photo','RAW/PICT0001.DNG':'negative','VIDEO/VID0001.AVI':'video','personal.txt':'leave alone'}
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:')&&req.url()!==url))errors.push(req.url())
  })
  p.on('download',()=>errors.push('Unexpected download'))
  if(!process.env.LIVE_REFERENCE)await p.route(url,r=>r.fulfill({body:firmware,headers:{'access-control-allow-origin':'*'}}))
  const snapshot=async stage=>{
   for(const width of [320,390,1250]){
    await p.setViewportSize({width,height:840})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),stage+' exceeds '+width)
    if(process.env.SCREENSHOTS&&platform==='Windows')await p.locator('#step-4').screenshot({path:'build/install-direct-'+stage+width+'.png'})
   }
  }
  try{
   await p.goto(base+'/#install',{waitUntil:'networkidle',timeout:30000})
   assert.equal(await p.isVisible('#open-once'),platform==='Linux')
   await p.evaluate(()=>{
    window.pickers=[]
    window.prompts=0
    window.writes=[]
    window.showDirectoryPicker=async options=>{
     pickers.push(options)
     return disk()
    }
    FileSystemDirectoryHandle.prototype.queryPermission=async function({mode}){
     return mode==='readwrite'&&!window.allow?'prompt':'granted'
    }
    FileSystemDirectoryHandle.prototype.requestPermission=async function({mode}){
     if(!navigator.userActivation.isActive||mode!=='readwrite')throw Error('Missing user action')
     window.prompts++
     if(window.deny)return 'denied'
     window.allow=true
     return 'granted'
    }
    const writable=FileSystemFileHandle.prototype.createWritable
    FileSystemFileHandle.prototype.createWritable=async function(opts){
     writes.push(this.name)
     const stream=await writable.call(this,opts)
     // Reinstall also saves the old settings in a subfolder. Pause only the
     // new settings at the top level, well before the update goes on the card.
     if(this.name===window.pauseFile&&(await (await disk()).resolve(this))?.length===1){
      window.pauseFile=null
      await new Promise(resolve=>{window.resumeCopy=resolve})
     }
     if(this.name.startsWith('JH_')&&window.truncate){
      const write=stream.write.bind(stream)
      stream.write=bytes=>write(bytes.slice(0,200))
     }
     return stream
    }
   })
   for(const [path,data] of Object.entries(media))await put(path,data)
   if(reinstall){
    await put('HACKMERA.DAT',previous)
    await put('HACKLOG.TXT',oldLog)
    await put('HMLINK.ID','Hackmera 11111111-2222-4333-8444-555555555555')
   }
   const before=await names()
   await click('#choose-card')
   await wait('#step-1[aria-current]')
   assert.ok(await p.isDisabled('#install-direct'))
   assert.equal(await p.getAttribute('#install-auto','aria-pressed'),'true')
   await click('#manual-sensor')
   await click('#modal button:has-text("'+sensor+'")')
   await click('#get-reference')
   await p.waitForSelector('#build-id.success',{timeout:35000})
   assert.ok(await p.isDisabled('#install-direct'))
   await click('#confirm')
   await click('#install-zip')
   assert.ok(await p.isVisible('#manual-copy')&&await p.isEnabled('#stage'))
   await click('#install-auto')
   assert.ok(await p.isHidden('#manual-copy')&&await p.isHidden('#stage')&&await p.isEnabled('#install-direct'))
   assert.equal(await p.evaluate(()=>prompts),0)
   if(platform==='Windows'){
    await snapshot('ready')
    await p.evaluate(()=>{window.deny=true})
    await click('#install-direct')
    await wait('#zip-status.caution')
    assert.ok(await p.isVisible('#stage')&&await p.isEnabled('#stage')&&await p.isChecked('#confirm'))
    assert.equal(await p.getAttribute('#install-zip','aria-pressed'),'true')
    assert.deepEqual(await names(),before)
    await snapshot('fallback')
    await p.evaluate(()=>{window.deny=false})
    await click('#install-auto')
    for(const [name,issue] of [['JH_other.bin','existing update'],['BACKUP.JSON','DCIM'],['DCIM/extra.jpg','drive changed'],['HACK.BIN','old Hackmera']]){
     await put(name,'unexpected')
     await p.evaluate(()=>{window.writes=[]})
     await click('#install-direct')
     await wait('#zip-status.caution')
     assert.ok((await p.textContent('#zip-status')).includes(issue),await p.textContent('#zip-status'))
     assert.deepEqual(await p.evaluate(()=>writes),[])
     assert.equal((await file(name)).toString(),'unexpected')
     await p.evaluate(async path=>{
      const parts=path.split('/')
      let dir=await disk()
      if(parts.length>1)dir=await dir.getDirectoryHandle(parts.shift())
      await dir.removeEntry(parts[0])
     },name)
    }
    await p.evaluate(()=>new Promise(locked=>{
     navigator.locks.request('hackmera-card',()=>new Promise(resolve=>{window.unlock=resolve;locked()}))
    }))
    await click('#install-direct')
    await wait('#zip-status.caution')
    assert.match(await p.textContent('#zip-status'),/Another card transfer/)
    assert.deepEqual(await names(),before)
    await p.evaluate(()=>{unlock();window.truncate=true})
    await click('#install-direct')
    await wait('#zip-status.caution')
    assert.match(await p.textContent('#zip-status'),/failed verification/)
    assert.deepEqual(await names(),before)
    assert.ok(await p.isHidden('#unplug-install')&&await p.isHidden('#first-boot'))
    await p.evaluate(()=>{window.truncate=false})
   }
   if(platform==='macOS'){
    await click('nav a[href="#camera"]')
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#animation')])
    await chooser.setFiles(['web/public/sunset.jpg','web/public/sunset.jpg'])
    await wait('#clear-animation')
    await click('nav a[href="#install"]')
   }
   await p.evaluate(()=>{window.writes=[];window.pauseFile='HACKMERA.DAT'})
   await click('#install-direct')
   await p.waitForFunction(()=>window.resumeCopy||document.querySelector('#zip-status.caution'))
   assert.equal(await p.evaluate(()=>typeof window.resumeCopy),'function',await p.textContent('#zip-status'))
   assert.ok(!(await names()).some(n=>n.startsWith('JH_')||n==='HACKLOG.TXT'))
   for(const id of ['connect','confirm','choose-card','install-direct','install-zip'])assert.ok(await p.isDisabled('#'+id))
   assert.ok(await p.isHidden('#unplug-install'))
   await p.evaluate(()=>resumeCopy())
   await wait('#zip-status:not(:has-text("Preparing")):is(.success,.caution)')
   assert.ok(await p.isVisible('#zip-status.success'),await p.textContent('#zip-status'))
   assert.ok(await p.isVisible('#step-5[aria-current]')&&await p.isVisible('#unplug-install'))
   assert.ok(await p.isHidden('#manual-copy')&&await p.isHidden('#extract-zip')&&await p.isHidden('#install-direct'))
   assert.ok(await p.isDisabled('#confirm')&&await p.isHidden('#install-method'))
   assert.doesNotMatch(await p.innerText('#step-5'),/extract|rename|copy the files|eject/i)
   const {writes,pickers,prompts}=await p.evaluate(()=>({writes,pickers,prompts}))
   assert.equal(prompts,platform==='Windows'?2:1)
   assert.equal(pickers.length,1)
   assert.equal(pickers[0].mode,'read')
   assert.equal(pickers[0].startIn,reinstall?'pictures':undefined)
   const after=await names()
   const updates=after.filter(n=>n.startsWith('JH_'))
   assert.equal(updates.length,1)
   const [update]=updates
   assert.equal(writes.at(-1),update)
   assert.ok(!after.some(n=>n.endsWith('.TMP')||n==='HACKLOG.TXT'))
   assert.deepEqual(await file('HACK.BIN'),module)
   const config=decodeConfig(await file('HACKMERA.DAT'))
   assert.equal(config.target,target)
   assert.equal(config.settings.animation,platform==='macOS')
   assert.equal(after.includes('HMINTRO.DAT'),config.settings.animation)
   const image=await p.evaluate(async name=>{
    const f=await (await (await disk()).getFileHandle(name)).getFile()
    const reader=new FileReader()
    return new Promise((resolve,reject)=>{
     reader.onload=()=>resolve(reader.result.split(',')[1])
     reader.onerror=reject
     reader.readAsDataURL(f)
    })
   },update)
   assert.equal(await installerName(target,update,Buffer.from(image,'base64')),update)
   if(reinstall){
    const folder=after.find(n=>/^HM[A-F0-9]{6}$/.test(n))
    assert.ok(folder)
    assert.deepEqual(await file(folder+'/HACKMERA.DAT'),previous)
    assert.equal((await file(folder+'/HACKLOG.TXT')).toString(),oldLog)
   }
   for(const [path,data] of Object.entries(media))assert.equal((await file(path)).toString(),data)
   await snapshot('verified')
   await wait('#first-boot')
   assert.ok(await p.isHidden('#installed'))
   await put('HACKLOG.TXT','Hackmera '+manifest[target].version+' '+target+' at 002e1698\r\nApplied config '+config.hash.toString(16).padStart(8,'0')+'.\r\nReady. Films 1.\r\n')
   await wait('#installed')
   assert.ok((await names()).includes(update))
   assert.deepEqual(errors,[])
   console.log('PASS',target,platform,'simulated platform, direct installation, verified update last, preserved media, Overview after startup')
  }catch(e){
   console.error(platform,errors,await p.textContent('#zip-status').catch(()=>''),await p.textContent('#build-id').catch(()=>''))
   throw e
  }finally{await p.close()}
 }
}finally{await browser.close();await service.close()}
