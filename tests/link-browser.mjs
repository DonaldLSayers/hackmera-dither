// End-to-end test of the actual browser storage APIs. The only directories
// returned by the picker belong to this isolated Chromium test profile.
import {chromium} from 'playwright'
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
  await p.addInitScript(()=>{
   Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}})
   const root=async name=>(await navigator.storage.getDirectory()).getDirectoryHandle(name,{create:true})
   window.disk=()=>root('camera')
   window.destination=()=>root('backups')
   window.showDirectoryPicker=async options=>{
    if(options.id==='hackmera-originals'&&options.mode==='read')return (await destination()).getDirectoryHandle(window.backupName)
    if(options.mode!=='readwrite')throw Error('Missing write grant')
    return options.id==='hackmera-drive'||window.nested?disk():destination()
   }
   window.entries=async dir=>{
    const names=[]
    for await(const name of dir.keys())names.push(name)
    return names.sort()
   }
   window.read=async(root,path)=>{
    const parts=path.split('/'),name=parts.pop()
    for(const part of parts)root=await root.getDirectoryHandle(part)
    const file=await (await root.getFileHandle(name)).getFile()
    return Array.from(new Uint8Array(await file.arrayBuffer()))
   }
   window.put=async(path,encoded)=>{
    const parts=path.split('/'),name=parts.pop()
    let dir=await disk()
    for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true})
    const h=await dir.getFileHandle(name,{create:true}),s=await h.createWritable()
    await s.write(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
    await s.close()
   }
   const write=FileSystemFileHandle.prototype.createWritable
   FileSystemFileHandle.prototype.createWritable=async function(opts){
    if(window.fullDisk&&this.name==='PICT0001.jpg')throw Error('Backup destination full')
    return write.call(this,opts)
   }
  })
  const put=(name,data)=>p.evaluate(([n,b])=>put(n,b),[name,Buffer.from(data).toString('base64')])
  const file=async name=>Buffer.from(await p.evaluate(async name=>read(await disk(),name),name))
  const names=()=>p.evaluate(async()=>entries(await disk()))
  const archives=()=>p.evaluate(async()=>entries(await destination()))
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
  const old=execFileSync('git',['show','ad4ea7a:web/public/kit/'+target+'.arm'])
  const module=await readFile('web/public/kit/'+target+'.arm')
  const {install}=await pack({target,base:await readFile(join('.research/repos',ref.repo,ref.file)),
   module,manifest,films:starters(),settings:defaultSettings()})
  const installer=Object.keys(install).find(n=>n.startsWith('JH_'))
  const log=(version,extra='')=>'Hackmera '+version+' '+target+' at 002e1698\r\n'+extra+'Ready. Films 1. RAW support 1. Startup 0.\r\n'
  const original=log('0.2.3-dev')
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
   await snapshot('available')
   await click('#start-update')
   const chooseBackup='#update-steps button:has-text("Choose backup folder")'
   assert.equal(await p.locator('#update-steps>li').count(),5)
   assert.ok(await p.isVisible('#update-steps>li:nth-child(1)[aria-current="step"]'))
   await snapshot('guide')
   await click('#update-steps button:has-text("Update later")')
   assert.ok(old.equals(await file('HACK.BIN')))
   await click('#start-update')
   await p.evaluate(()=>window.nested=true)
   await click(chooseBackup)
   await wait('#toast:has-text("separate backup folder")')
   await p.evaluate(()=>{window.nested=false;window.fullDisk=true})
   await click(chooseBackup)
   await wait('#device-care:has-text("Backup destination full")')
   assert.ok(old.equals(await file('HACK.BIN')))
   // Reload with permissions restored. The saved ID and directory grants
   // must suffice without another user gesture or access to a physical disk.
   await p.reload({waitUntil:'networkidle'})
   await wait('#device-care:has-text("Disconnect from Hackmera")')
   await snapshot('ready')
   assert.ok(module.equals(await file('HACK.BIN')))
   const verified=await p.evaluate(async()=>{
    const root=await destination()
    for(const folder of await entries(root)){
     const dir=await root.getDirectoryHandle(folder)
     if((await entries(dir)).includes('backup.json'))return folder
    }
   })
   assert.ok(verified)
   for(const [path,content] of Object.entries(data)){
    const b=Buffer.from(await p.evaluate(async([name,path])=>read(await (await destination()).getDirectoryHandle(name),path),[verified,path]))
    assert.ok(b.equals(Buffer.from(content)),path)
    if(path!=='HACK.BIN')assert.ok(b.equals(await file(path)),path)
   }
   const backupCount=(await archives()).length
   await p.reload({waitUntil:'networkidle'})
   await wait('#device-care:has-text("Disconnect from Hackmera")')
   assert.equal((await archives()).length,backupCount)
   const previousBackups=await archives()
   await click('#device-care button:has-text("Back up now")')
   await wait('#device-care:has-text("Backup verified in")')
   const recent=(await archives()).find(n=>!previousBackups.includes(n))
   const receipt=await p.evaluate(async name=>{
    const root=await (await destination()).getDirectoryHandle(name)
    return JSON.parse(await (await (await root.getFileHandle('backup.json')).getFile()).text())
   },recent)
   assert.equal(receipt.bootVersion,'0.2.3-dev')
   assert.equal(receipt.version,manifest[target].version)
   assert.equal(receipt.moduleHash,manifest[target].sha256)
   const hash=decodeConfig(data['HACKMERA.DAT']).hash.toString(16).padStart(8,'0')
   const booted=log(manifest[target].version,'Applied config '+hash+'.\r\n')
   const active=n=>'#update-wait #update-steps>li:nth-child('+n+')[aria-current="step"]'
   await click(target==='v008'?'#update-steps button:has-text("Disconnect camera")':'#disconnect')
   await wait(active(4))
   assert.equal(await p.locator('#update-steps>li.complete').count(),3)
   assert.ok(await p.isDisabled('#connect'))
   assert.equal(await p.locator('#update-wait button:has-text("Reconnect now")').count(),0)
   await snapshot('eject')
   await p.reload({waitUntil:'networkidle'})
   await wait(active(4))
   assert.ok(await p.isHidden('#card-strip'))
   assert.ok(await p.isHidden('#install-guide'))
   if(target==='v008'){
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
    await wait(active(4))
    const link=await file('HMLINK.ID')
    await p.evaluate(async()=>{await (await disk()).removeEntry('HACKLOG.TXT')})
    await wait(active(5))
    await snapshot('restart')
    await put('HMLINK.ID','some other card')
    await put('HACKLOG.TXT',booted)
    await wait('#update-wait:has-text("A different card")')
    assert.ok(await p.isHidden('#card-strip'))
    await put('HACKLOG.TXT',original)
    await put('HMLINK.ID',link)
    await wait('#update-wait:has-text("still reports the previous version")')
    await wait(active(4))
    assert.ok(await p.isHidden('#card-strip'))
   }else{
    // A quick replug can occur entirely between polls. The camera can reuse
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
   assert.equal(await p.locator('#update-steps>li.complete').count(),5)
   await snapshot('complete')
   await click('#update-steps button:has-text("Done")')
   await wait('#device-care:has-text("Up to date")')
   await p.evaluate(async name=>{
    window.backupName=name
    for(const [sub,n] of [['DCIM','PICT0001.jpg'],['RAW','PICT0001.DNG'],['HMETA','PICT0001.HMR']]){
     await (await (await disk()).getDirectoryHandle(sub)).removeEntry(n)
    }
   },verified)
   await click('#connect')
   await click('#modal button:has-text("Refresh card")')
   await wait('#device-care:has-text("Up to date")')
   await click('#device-care button:has-text("Copy photos back")')
   await wait('#modal:has-text("Copy photos back")')
   assert.equal(await p.locator('#modal input[type=checkbox]').count(),1)
   await click('#modal label:has-text("PICT0001.jpg")')
   await click('#modal button:has-text("Copy to camera")')
   await wait('#device-care:has-text("Copied and verified")')
   for(const [path,content] of Object.entries({...data,'HACK.BIN':module,'HACKLOG.TXT':booted}))assert.ok(Buffer.from(content).equals(await file(path)),path)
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
   await wait('#device-care:has-text("Automatic updates on")')
   await click('nav a[href="#camera"]')
   await p.selectOption('#start',{index:1})
   await click('#send')
   await click('#modal button:has-text("Write and verify")')
   await p.waitForSelector('#modal',{state:'hidden'})
   assert.equal(decodeConfig(await file('HACKMERA.DAT')).settings.start,1)
   const synced=await file('HACKMERA.DAT')
   await click('#send')
   await click('#modal button:has-text("Write and verify")')
   await wait('#toast:has-text("already synced")')
   assert.ok(synced.equals(await file('HACKMERA.DAT')))
   assert.ok(module.equals(await file('HACK.BIN')))
   assert.match(await p.textContent('#device-care'),/Settings saved/)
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
   console.log('PASS',target,'Linux link, cleanup, failed backup, verified update, media return, Overview disconnect, reconnect, sync, card swap and forget')
  }catch(e){
   console.log((await p.textContent('#device-care')).slice(-450),await p.textContent('#toast'),errors)
   throw e
  }finally{await p.close()}
 }
}finally{await service.close();await browser.close()}
