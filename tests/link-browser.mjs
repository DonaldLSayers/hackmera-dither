import {cameraFixture} from './camera-fixture.mjs'
// End-to-end test of the actual browser storage APIs. The only directories
// returned by the picker belong to this isolated Chromium test profile.
import {chromium} from 'playwright'
import {unzipSync} from 'fflate'
import {preview} from 'vite'
import {resolve,join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {pack} from '../web/kit.js'
import {starters,defaultSettings} from '../web/model.js'
import {decodeConfig} from '../web/card.js'
const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const browser=await chromium.launch()
const manifest=JSON.parse(await readFile('web/public/kit/manifest.json'))
try{
 for(const ref of Object.values(references)){
  const {target}=ref
  const p=await browser.newPage({viewport:{width:1250,height:840}})
  p.setDefaultTimeout(7500)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:')))errors.push('Unexpected request outside the app')
  })
  const {put,file,names,archives}=await cameraFixture(p)
  const click=s=>p.locator(s).click()
  const wait=s=>p.waitForSelector(s)
  const snapshot=async stage=>{
   if(!process.env.SCREENSHOTS||ref!==references.early)return
   for(const width of [1250,390,320]){
    await p.setViewportSize({width,height:840})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    await p.screenshot({path:'build/pair-'+stage+'-'+width+'.png',fullPage:true})
   }
   await p.setViewportSize({width:1250,height:840})
  }
  const old=execFileSync('git',['show','db1ab7d:web/public/kit/'+target+'.arm'])
  const module=await readFile('web/public/kit/'+target+'.arm')
  const {install}=await pack({target,base:await readFile(join('.research/repos',ref.repo,ref.file)),
   module,manifest,films:starters(),settings:defaultSettings()})
  const installer=Object.keys(install).find(n=>n.startsWith('JH_'))
  const log=(version,extra='')=>'Hackmera '+version+' '+target+' at 002e1698\r\n'+extra+'Ready. Films 1. RAW support 1. Startup 0.\r\n'
  const original=log('0.2.4-dev')
  const data={'HACK.BIN':old,'HACKMERA.DAT':install['HACKMERA.DAT'],'HACKLOG.TXT':original,
   'DCIM/PICT0001.jpg':await readFile('web/public/sunset.jpg'),'RAW/PICT0001.DNG':'negative',
   'HMETA/PICT0001.HMR':'record','VIDEO/VID0001.AVI':'movie','SPIDCIM/PICT0002.JPG':'copied','HMST0.DAT':'prefs'}
  try{
   await p.goto(base+'/#install',{waitUntil:'networkidle',timeout:30000})
   for(const [name,b] of Object.entries(data))await put(name,b)
   await put('personal.txt','untouched')
   await put(installer,install[installer])
   await click('#link-camera')
   await snapshot('choose')
   await click('#modal button:has-text("Choose camera drive")')
   await wait('#device-care:has-text("Completed installer removed")')
   assert.ok(!(await names()).includes(installer))
   assert.ok((await names()).includes('HMLINK.ID'))
   assert.ok(old.equals(await file('HACK.BIN')))
   // Simulate a previous release with an automatic backup and update grant.
   await p.evaluate(async()=>{
    const backupDir=await destination()
    await new Promise((ok,fail)=>{
     const req=indexedDB.open('hackmera.connections',1)
     req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('devices','readwrite')
      const store=tx.objectStore('devices'),record=store.get('last')
      record.onsuccess=()=>store.put({...record.result,backupDir,automatic:true},'last')
      tx.oncomplete=()=>{db.close();ok()}
      tx.onabort=()=>fail(tx.error)
     }
     req.onerror=()=>fail(req.error)
    })
   })
   await p.reload({waitUntil:'networkidle'})
   await wait('#start-update')
   const retained=await p.evaluate(()=>new Promise((ok,fail)=>{
    const req=indexedDB.open('hackmera.connections',1)
    req.onsuccess=()=>{
     const db=req.result
     const link=db.transaction('devices').objectStore('devices').get('last')
     link.onsuccess=()=>{db.close();ok(Object.keys(link.result))}
     link.onerror=()=>fail(link.error)
    }
    req.onerror=()=>fail(req.error)
   }))
   assert.ok(retained.includes('link')&&!retained.includes('automatic')&&!retained.includes('backupDir'))
   assert.doesNotMatch(await p.innerText('#device-care'),/automatic updates|backup folder/i)
   assert.ok(old.equals(await file('HACK.BIN')))
   assert.deepEqual(await archives(),[])
   await p.evaluate(()=>{
    window.extraPickers=0
    window.showDirectoryPicker=async()=>{extraPickers++;throw Error('Unexpected folder selection')}
   })
   await snapshot('available')
   assert.ok(await p.isVisible('#camera-guide'))
   await click('#start-update')
   assert.ok(await p.isHidden('#camera-guide'))
   const download='#update-steps button:has-text("Back up photos and videos")'
   const installUpdate='#update-steps button:has-text("Install update")'
   assert.equal(await p.locator('#update-steps>li').count(),4)
   assert.ok(await p.isVisible('#update-steps>li:nth-child(1)[aria-current="step"]'))
   assert.doesNotMatch(await p.innerText('#update-steps'),/folder|automat/i)
   await snapshot('guide')
   await click('#update-steps button:has-text("Update later")')
   assert.ok(await p.isVisible('#camera-guide'))
   assert.ok(old.equals(await file('HACK.BIN')))
   await click('#start-update')
   // A short read must leave the update disabled, with a way to retry.
   await p.evaluate(()=>{
    const stream=File.prototype.stream
    File.prototype.stream=function(){
     if(this.name.endsWith('.AVI')){
      File.prototype.stream=stream
      return this.slice(0,1).stream()
     }
     return stream.call(this)
    }
   })
   await click(download)
   await wait('#update-steps output.caution')
   assert.ok(await p.isHidden(installUpdate))
   assert.ok(old.equals(await file('HACK.BIN')))
   const [dl]=await Promise.all([p.waitForEvent('download'),click(download)])
   assert.match(dl.suggestedFilename(),/^Charmera-photos-.*\.zip$/)
   const zip=unzipSync(await readFile(await dl.path()))
   const expected=Object.keys(data).filter(name=>/^(DCIM|RAW|SPIDCIM|VIDEO)\//.test(name))
   assert.deepEqual(Object.keys(zip).sort(),expected.sort())
   for(const name of expected)assert.ok(Buffer.from(zip[name]).equals(Buffer.from(data[name])),name)
   await wait(installUpdate)
   assert.ok(await p.isVisible('#update-steps>li:nth-child(2)[aria-current="step"]'))
   assert.ok(old.equals(await file('HACK.BIN')))
   assert.equal(await p.evaluate(()=>extraPickers),0)
   await snapshot('downloaded')
   await put('DCIM/PICT9999.JPG','added since backup')
   await click(installUpdate)
   await wait('#update-steps output.caution:has-text("files changed")')
   assert.ok(old.equals(await file('HACK.BIN')))
   await p.evaluate(async()=>{await (await (await disk()).getDirectoryHandle('DCIM')).removeEntry('PICT9999.JPG')})
   await click(installUpdate)
   const ready='#device-care #update-steps>li:nth-child(3)[aria-current="step"]:has-text("unplug USB-C")'
   await wait(ready)
   assert.equal(await p.evaluate(()=>extraPickers),0)
   assert.doesNotMatch(await p.innerText('#update-steps'),/\beject|Disconnect camera|folder|verified backup/i)
   assert.equal(await p.locator('#update-steps>li.complete').count(),2)
   await snapshot('ready')
   assert.ok(module.equals(await file('HACK.BIN')))
   for(const [path,content] of Object.entries(data)){
    if(path!=='HACK.BIN')assert.ok(Buffer.from(content).equals(await file(path)),path)
   }
   await p.reload({waitUntil:'networkidle'})
   await wait(ready)
   assert.deepEqual(await archives(),[])
   const hash=decodeConfig(data['HACKMERA.DAT']).hash.toString(16).padStart(8,'0')
   const booted=log(manifest[target].version,'Applied config '+hash+'.\r\n')
   const active=n=>'#update-wait #update-steps>li:nth-child('+n+')[aria-current="step"]'
   if(target==='v008'){
    // The optional Overview disconnect still works and survives a reload.
    await click('#disconnect')
    await wait(active(3))
    assert.ok(await p.isDisabled('#connect'))
    assert.equal(await p.locator('#update-wait button:has-text("Reconnect now")').count(),0)
    await snapshot('unplug')
    await p.reload({waitUntil:'networkidle'})
    await wait(active(3))
    assert.ok(await p.isHidden('#card-strip'))
    assert.ok(await p.isHidden('#install-guide'))
    // Losing permission or seeing a different drive must never count as a boot.
    await p.evaluate(()=>{
     const query=FileSystemDirectoryHandle.prototype.queryPermission
     window.blocked=true
     FileSystemDirectoryHandle.prototype.queryPermission=function(opts){
      return window.blocked&&this.name==='camera'?'prompt':query.call(this,opts)
     }
    })
    await wait('#update-wait button:has-text("Allow camera access")')
    await p.evaluate(()=>{window.blocked=false})
    await click('#update-wait button:has-text("Allow camera access")')
    await wait(active(3))
    const link=await file('HMLINK.ID')
    await p.evaluate(async()=>{await (await disk()).removeEntry('HACKLOG.TXT')})
    await wait(active(4))
    await snapshot('restart')
    await put('HMLINK.ID','some other card')
    await put('HACKLOG.TXT',booted)
    await wait('#update-wait:has-text("A different card")')
    assert.ok(await p.isHidden('#card-strip'))
    await put('HACKLOG.TXT',original)
    await put('HMLINK.ID',link)
    await wait('#update-wait:has-text("still reports the previous version")')
    await wait(active(3))
    assert.ok(await p.isHidden('#card-strip'))
   }else{
    // No disconnect click. A quick replug can occur between polls. The camera can reuse
    // the same date, so the version inside the log must decide completion.
    await p.evaluate(async()=>{
     const before=await (await (await disk()).getFileHandle('HACKLOG.TXT')).getFile()
     const get=FileSystemFileHandle.prototype.getFile
     FileSystemFileHandle.prototype.getFile=async function(){
      const f=await get.call(this)
      if(this.name==='HACKLOG.TXT')Object.defineProperty(f,'lastModified',{value:before.lastModified})
      return f
     }
    })
   }
   await put('HACKLOG.TXT',booted)
   await wait('#device-care:has-text("Update complete")')
   assert.equal(await p.locator('#update-steps>li.complete').count(),4)
   await snapshot('complete')
   await click('#update-steps button:has-text("Done")')
   await wait('#device-care:has-text("Up to date")')
   const [copy]=await Promise.all([p.waitForEvent('download'),click('#device-care button:has-text("Back up photos and videos")')])
   assert.deepEqual(Object.keys(unzipSync(await readFile(await copy.path()))).sort(),expected)
   assert.deepEqual(await archives(),[])
   assert.ok(module.equals(await file('HACK.BIN')))
   // Full folder copies for returning media remain separate from updates.
   const recovery='#device-care summary:has-text("Full backup")'
   const full='#device-care button:has-text("Create full backup")'
   await click(recovery)
   await p.evaluate(()=>window.nested=true)
   await click(full)
   await wait('#device-care:has-text("separate backup folder")')
   await p.evaluate(()=>{window.nested=false;window.fullDisk=true})
   await click(recovery)
   await click(full)
   await wait('#device-care:has-text("Backup destination full")')
   assert.ok(module.equals(await file('HACK.BIN')))
   await p.evaluate(()=>window.fullDisk=false)
   await click(recovery)
   await click(full)
   await wait('#device-care:has-text("Backup verified in")')
   const verified=await p.evaluate(async()=>{
    const root=await destination()
    for(const folder of await entries(root)){
     const dir=await root.getDirectoryHandle(folder)
     if((await entries(dir)).includes('backup.json'))return folder
    }
   })
   assert.ok(verified)
   const receipt=await p.evaluate(async name=>{
    const root=await (await destination()).getDirectoryHandle(name)
    return JSON.parse(await (await (await root.getFileHandle('backup.json')).getFile()).text())
   },verified)
   assert.equal(receipt.bootVersion,manifest[target].version)
   assert.equal(receipt.version,manifest[target].version)
   assert.equal(receipt.moduleHash,manifest[target].sha256)
   for(const [path,content] of Object.entries({...data,'HACK.BIN':module,'HACKLOG.TXT':booted})){
    const b=Buffer.from(await p.evaluate(async([name,path])=>read(await (await destination()).getDirectoryHandle(name),path),[verified,path]))
    assert.ok(b.equals(Buffer.from(content)),path)
   }
   await p.evaluate(async name=>{
    window.backupName=name
    for(const [sub,n] of [['DCIM','PICT0001.jpg'],['RAW','PICT0001.DNG'],['HMETA','PICT0001.HMR']]){
     await (await (await disk()).getDirectoryHandle(sub)).removeEntry(n)
    }
   },verified)
   await click('#connect')
   await click('#modal button:has-text("Refresh card")')
   await wait('#device-care:has-text("Up to date")')
   await click(recovery)
   await click('#device-care button:has-text("Copy photos back")')
   await wait('#modal:has-text("Copy photos back")')
   assert.equal(await p.locator('#modal input[type=checkbox]').count(),1)
   await click('#modal label:has-text("PICT0001.jpg")')
   await click('#modal button:has-text("Copy to camera")')
   await wait('#device-care:has-text("Copied and verified")')
   for(const [path,content] of Object.entries({...data,'HACK.BIN':module,'HACKLOG.TXT':booted}))assert.ok(Buffer.from(content).equals(await file(path)),path)
   await click(recovery)
   await click('#device-care button:has-text("Copy photos back")')
   await wait('#modal:has-text("No missing")')
   await click('#dismiss')
   await click('#installed #disconnect')
   await p.waitForSelector('#card-strip',{state:'hidden'})
   await wait('#saved-status:has-text("Disconnected")')
   await p.waitForTimeout(2500)
   assert.ok(await p.isHidden('#card-strip'))
   assert.ok((await names()).includes('HMLINK.ID'))
   await click('#connect')
   await wait('#device-care:has-text("Up to date")')
   assert.doesNotMatch(await p.innerText('#device-care'),/automatic updates/i)
   await click('nav a[href="#camera"]')
   await p.selectOption('#start',{index:1})
   await click('#send')
   await click('#modal button:has-text("Write and verify")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.equal(decodeConfig(await file('HACKMERA.DAT')).settings.start,1)
   const synced=await file('HACKMERA.DAT')
   await click('#send')
   await click('#modal button:has-text("Write and verify")')
   await wait('#toast:has-text("files already match")')
   assert.ok(synced.equals(await file('HACKMERA.DAT')))
   assert.ok(module.equals(await file('HACK.BIN')))
   assert.match(await p.textContent('#device-care'),/Waiting for camera confirmation/)
   assert.equal((await file('personal.txt')).toString(),'untouched')
   const identity=await file('HMLINK.ID')
   await put('HMLINK.ID','some other card')
   await p.waitForSelector('#card-strip',{state:'hidden'})
   await put('HMLINK.ID',identity)
   await wait('#card-strip:visible')
   await click('#connect')
   await click('#modal button:has-text("Disconnect and forget")')
   await p.waitForSelector('#card-strip',{state:'hidden'})
   await p.reload({waitUntil:'networkidle'})
   assert.ok(await p.isHidden('#card-strip'))
   assert.deepEqual(errors,[])
   console.log('PASS',target,'Linux link, former automatic opt-in ignored, media ZIP, failed backup, explicit verified update, media return, Overview disconnect, reconnect, sync, card swap and forget')
  }catch(e){
   console.log((await p.textContent('#device-care')).slice(-450),await p.textContent('#toast'),errors)
   throw e
  }finally{await p.close()}
 }
}finally{await service.close();await browser.close()}
