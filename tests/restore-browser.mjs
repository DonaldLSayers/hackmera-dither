// A read-only folder uses the manual ZIP flow. Both names must be ready
// to copy as-is. The optional card check runs before unplugging.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {references} from '../web/reference.js'
import {defaultSettings,encodeConfig,starters} from '../web/model.js'

const service=await preview({root:'web',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}})
const base=process.env.SITE_URL||'http://127.0.0.1:'+service.httpServer.address().port
const root=await mkdtemp(join(tmpdir(),'hackmera-restore-'))
const browser=await chromium.launch()
const fixture=r=>join('.research/repos',r.repo,r.file)
try{
 for(const ref of Object.values(references)){
  const {target,sensor}=ref
  const other=ref===references.early?references.late:references.early
  const data=await readFile(fixture(ref))
  const card=join(root,target)
  const put=(name,bytes)=>writeFile(join(card,name),bytes)
  const log=r=>'Hackmera 0.2.3-dev '+r.target+' at 00120000\r\nReady. Films 1.'
  await mkdir(join(card,'DCIM'),{recursive:true})
  await put('DCIM/PICT0001.JPG',await readFile('web/public/sunset.jpg'))
  await put('HACKLOG.TXT',log(ref))
  await put('HACKMERA.DAT',encodeConfig(starters(),{...defaultSettings(),target}))
  await put('HACK.BIN',Buffer.alloc(65536))
  const p=await browser.newPage({viewport:{width:1366,height:768}})
  p.setDefaultTimeout(9500)
  const errors=[],requests=[]
  p.on('pageerror',err=>errors.push(err.message))
  p.on('request',req=>{
   if(req.method()!=='GET'||req.postData())errors.push('Unexpected file upload')
   if(!req.url().startsWith(base+'/')&&!req.url().startsWith('blob:'))requests.push(req.url())
  })
  await p.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{value:{platform:'Linux'}}))
  let damage=true
  await p.route('https://raw.githubusercontent.com/**',r=>{
   if(damage)return r.fulfill({body:Buffer.alloc(data.length),headers:{'access-control-allow-origin':'*'}})
   if(process.env.LIVE_REFERENCE)return r.continue()
   return r.fulfill({body:data,headers:{'access-control-allow-origin':'*'}})
  })
  const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent()
  const pick=async(s,path=card)=>{
   const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click(s)])
   await chooser.setFiles(path)
  }
  const download=async s=>{
   const [item]=await Promise.all([p.waitForEvent('download',{timeout:35000}),click(s)])
   return readFile(await item.path())
  }
  const inspect=async name=>{
   await p.evaluate(()=>document.fonts.ready)
   for(const width of [320,390,761,980,1101,1366]){
    await p.setViewportSize({width,height:768})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' exceeds '+width)
    if(process.env.SCREENSHOTS&&target==='v008'&&[390,1366].includes(width))await p.screenshot({path:'build/restore-'+name+width+'.png',fullPage:true})
   }
  }
  await p.goto(base+'/#restore',{waitUntil:'networkidle',timeout:30000})
  assert.equal(await text('nav a:last-child'),'Restore')
  assert.ok(await p.isVisible('#page-restore'))
  assert.ok(await p.isHidden('#restore-version'))
  const step=async n=>{
   const steps=p.locator('#restore-steps>li:visible')
   assert.equal(await steps.count(),6)
   assert.ok(await steps.evaluateAll(items=>items.every((item,i)=>!i||item.offsetTop>items[i-1].offsetTop)))
   assert.ok(await p.isVisible('#restore-steps>li:nth-child('+n+')[aria-current="step"]'))
  }
  await step(1)
  assert.ok(await p.isHidden('#restore-last-files'))
  assert.doesNotMatch(await text('#page-restore'),/rename|reconnect/i)
  await inspect('start')
  await pick('#restore-jpeg','web/public/sunset.jpg')
  await p.waitForSelector('#restore-family.caution')
  assert.ok(await p.isHidden('#restore-version'))
  await pick('#restore-connect')
  await p.waitForSelector('#restore-family.success')
  assert.match(await text('#restore-family'),new RegExp(sensor))
  assert.ok(await p.isDisabled('#restore-download'))
  await click('#restore-manual')
  await click('#modal button:has-text("'+other.sensor+'")')
  assert.match(await text('#restore-family'),/disagree/)
  assert.ok(await p.isHidden('#restore-version'))
  await click('#restore-manual')
  await click('#modal button:has-text("'+sensor+'")')
  await click('#restore-confirm')
  await step(2)
  assert.ok(await p.isDisabled('#restore-download'))
  await click('#restore-ready')
  await step(3)
  await inspect('identified')
  assert.doesNotMatch(await text('#page-restore'),/back ?up|I already have a Kodak file/i)
  assert.equal(await p.locator('#restore-local,#restore-folder,#restore-backup').count(),0)
  assert.equal(requests.length,0)
  await click('#restore-download')
  await p.waitForSelector('#restore-status:has-text("discarded")')
  assert.ok(await p.isHidden('#restore-copy'))
  damage=false
  const saved=unzipSync(await download('#restore-download'))
  const name=target==='v008'?'JH_5408202505201029_0852C329.bin':'JH_5408202505201029_0852E193.bin'
  assert.deepEqual(Object.keys(saved),['HACK.BIN',name])
  assert.deepEqual(Buffer.from(saved[name]),data.subarray(0,0x169000))
  assert.deepEqual(Buffer.from(saved['HACK.BIN']),await readFile('web/public/kit/'+target+'.arm'))
  assert.equal(await text('#restore-name'),name)
  assert.equal(requests.length,2)
  assert.ok(requests.every(u=>u==='https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file))
  await inspect('copy')
  assert.ok(await p.isHidden('#restore-unplug'))
  assert.ok(await p.isDisabled('#restore-restarted'))
  assert.doesNotMatch(await text('#page-restore'),/\beject|safe removal/i)

  await click('#restore-copied')
  await step(4)
  assert.ok(await p.isVisible('#restore-unplug'))
  assert.ok(await p.isVisible('#restore-reader'))
  assert.equal(await p.locator('#restore-start input').count(),1)
  assert.ok(await p.isEnabled('#restore-restarted'))
  await click('#restore-copied')
  await step(3)
  assert.ok(await p.isHidden('#restore-unplug'))
  assert.ok(await p.isDisabled('#restore-restarted'))
  await click('#restore-copied')
  await click('#restore-manual-check summary')
  await click('#restore-downloads summary')
  assert.deepEqual(await download('#restore-archive'),data)
  await put('HACK.BIN',saved['HACK.BIN'])
  await put(name,saved[name].subarray(0,80))
  await pick('#restore-verify')
  await p.waitForSelector('#restore-check:has-text("Copy mismatch")')
  assert.ok(await p.isHidden('#restore-unplug'))
  assert.ok(await p.isDisabled('#restore-restarted'))
  await step(3)
  assert.equal(await text('#restore-name'),name)
  await put(name,saved[name])
  await put('JH_OLD.bin','')
  await pick('#restore-verify')
  await p.waitForSelector('#restore-check:has-text("Move other")')
  await rm(join(card,'JH_OLD.bin'))
  await put('HACKLOG.TXT',log(other))
  await pick('#restore-verify')
  await p.waitForSelector('#restore-check:has-text("different camera")')
  assert.equal(await text('#restore-name'),name)
  await put('HACKLOG.TXT',log(ref))
  await p.reload({waitUntil:'networkidle',timeout:30000})
  await click('#restore-manual')
  await click('#modal button:has-text("'+sensor+'")')
  await click('#restore-confirm')
  await step(2)
  assert.ok(await p.isDisabled('#restore-download'))
  await click('#restore-ready')
  await step(3)
  const repeated=unzipSync(await download('#restore-download'))
  assert.deepEqual(repeated,saved)
  await click('#restore-manual-check summary')
  await p.waitForSelector('#restore-copy:visible')
  await pick('#restore-verify')
  await p.waitForSelector('#restore-check.success')
  await step(4)
  assert.ok(await p.isVisible('#restore-unplug'))
  await p.reload({waitUntil:'networkidle',timeout:30000})
  await step(4)
  assert.ok(await p.isVisible('#restore-unplug'))
  assert.ok(await p.isEnabled('#restore-restarted'))
  await click('#restore-restarted')
  await step(5)
  assert.ok(await p.isHidden('#restore-last-files'))
  await click('#restore-done')
  await step(6)
  assert.deepEqual(await p.locator('#restore-last-files code').allTextContents(),[name,'HACK.BIN'])
  assert.ok(await p.isHidden('#restore-final-remove'))
  assert.ok(await p.isVisible('#restore-final-manual'))
  await inspect('cleanup')
  await click('#restore-final-manual')
  assert.equal(await p.locator('#restore-steps>li.complete').count(),6)
  assert.match(await text('#restore-result'),/You confirmed/)
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('hackmera.restore-steps')),null)
  assert.deepEqual(await p.locator('#restore-start .camera-view use').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),
   ['./install-camera.svg#updating','./install-camera.svg#complete'])
  const sum=saved[name].reduce((a,b)=>a+b,0).toString(16).toUpperCase().padStart(8,'0')
  assert.equal(await text('#restore-name'),'JH_5408202505201029_'+sum+'.bin')
  assert.equal(requests.length,3)
  await inspect('verified')
  await click('#restore-again')
  assert.equal(await text('#restore-name'),'')
  await step(1)
  assert.deepEqual(errors,[])
  console.log('PASS',target,'independent Restore, camera identification, corrupted and conflicting files, GitHub recovery ZIP, no backup prompts, verification and final name')
  await p.close()
 }
}finally{await service.close();await browser.close();await rm(root,{recursive:true,force:true})}
