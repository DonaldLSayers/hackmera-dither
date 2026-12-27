import {chromium,firefox} from 'playwright'
import {preview} from 'vite'
import {readFile,mkdir} from 'node:fs/promises'
import {zipSync} from 'fflate'
import assert from 'node:assert/strict'
const headers=JSON.parse(await readFile('repair/vercel.json')).headers[0].headers
const service=process.env.REPAIR_URL?null:await preview({root:'repair',preview:{
  port:0,host:'127.0.0.1',headers:Object.fromEntries(headers.map(({key,value})=>[key,value]))
}})
const base=process.env.REPAIR_URL||'http://127.0.0.1:'+service.httpServer.address().port
const sizes=[320,360,390,620,621,768,900,901,1011,1280,1440]
const file=(name,buffer)=>({name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)})
const snap=process.env.SCREENSHOTS
if(snap)await mkdir('build/repair-check',{recursive:true})
try{
  for(const engine of [chromium,firefox]){
    const browser=await engine.launch()
    try{
      const ctx=await browser.newContext()
      const p=await ctx.newPage()
      p.setDefaultTimeout(4500)
      const errors=[],requests=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
      p.on('request',req=>requests.push([req.method(),req.url()]))
      const response=await p.goto(base+'/',{waitUntil:'networkidle'})
      assert.equal(response.status(),200)
      assert.match(response.headers()['content-security-policy'],/connect-src 'none'/)
      assert.ok(requests.every(([m,url])=>m==='GET'&&url.startsWith(base+'/')),JSON.stringify(requests))
      await p.evaluate(()=>document.fonts.ready)
      requests.length=0
      const step=i=>p.locator('nav button').nth(i).click()
      const other=async(id,value)=>{
        await p.selectOption('#'+id,'Other')
        assert.ok(await p.isVisible('#'+id+'-other'))
        await p.fill('#'+id+'-other',value)
      }
      async function layout(name){
        for(const width of sizes){
          await p.setViewportSize({width,height:800})
          assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' exceeds '+width)
          if(snap&&engine===chromium&&[390,1280].includes(width))await p.screenshot({path:'build/repair-check/'+name+width+'.png',fullPage:true})
        }
      }
      await p.click('#privacy')
      assert.match(await p.innerText('#info'),/Nothing.*uploaded/)
      await p.keyboard.press('Escape')
      await step(4)
      assert.ok(await p.isVisible('#empty'))
      await p.click('#start')
      assert.equal(await p.locator('.previews .glyph-Check:visible').count(),0)
      await p.locator('#panel-0 .chips label').last().click()
      await p.fill('#photo-other','DESELECTED')
      await p.locator('.previews label').first().click()
      assert.equal(await p.locator('.previews .glyph-Check:visible').count(),1)
      assert.ok(await p.isHidden('#photo-other'))
      await p.selectOption('#video','Stays on the menu')
      await p.selectOption('#menu-state','Both work')
      await p.selectOption('#sound','Yes')
      await p.locator('.more summary').click()
      await p.selectOption('#settings','Only Kodak settings')
      await p.locator('.more summary').click()
      await layout('symptoms')
      await p.click('#next')
      await other('edition','Blue <test> & yellow')
      await p.selectOption('#install-version',{index:1})
      await p.selectOption('#identify',{index:2})
      await p.selectOption('#install-progress',{index:1})
      await layout('installation')
      await p.click('#next')
      await p.locator('#panel-2 .chips label').first().click()
      await p.selectOption('#try1-version',{index:1})
      await p.selectOption('#try1-progress','Upgrade reached 100%')
      await p.selectOption('#try1-after',{index:2})
      await p.click('#add')
      await p.selectOption('#try2-version',{index:2})
      await p.selectOption('#try2-progress','Upgrade stopped below 100%')
      await p.selectOption('#try2-stop','50–74%')
      await step(4)
      assert.match(await p.textContent('#report'),/Stopped at — 50–74%/)
      await step(2)
      await p.selectOption('#try2-progress','No Upgrade screen appeared')
      await other('try2-transfer','Copied from another computer')
      await p.click('#add')
      await p.selectOption('#try3-after',{index:4})
      await p.locator('.remove-attempt').last().click()
      await layout('restores')
      await p.click('#next')
      assert.match(await p.innerText('#panel-3'),/never uploaded/)
      assert.match(await p.innerText('#panel-3'),/installer.zip.*restore-usb.zip/s)
      await p.setInputFiles('#photos input',file('private-MYNAME.jpg','PRIVATE PHOTO BYTES'))
      await p.waitForSelector('#photos li.attention')
      const module=await readFile('web/public/kit/v008.arm')
      const zip=zipSync({'HACK.BIN':module,'JH_5408202505201029_0852C329.bin':new Uint8Array()},{level:0})
      await p.setInputFiles('#software input',[
        file('HACKLOG.TXT','Hackmera 0.2.7-dev v008 at 00120000\r\nSECRET TEXT'),
        file('MYNAME.zip',zip),file('HACK.BIN',module)])
      await p.waitForSelector('#software li.attention')
      await p.locator('#software li button').last().click()
      await layout('files')
      await p.click('#next')
      const report=await p.textContent('#report')
      assert.match(report,/Photo — Stays on menu.*Menus and playback — Both work.*Button sounds — Yes.*Only Kodak settings/s)
      assert.match(report,/Edition — Other — Blue <test> & yellow.*Version — v008.*Upgrade reached 100%/s)
      assert.match(report,/Kodak restore 1.*v008.*100%.*Kodak restore 2.*v012.*Copied from another computer.*No Upgrade screen/s)
      assert.match(report,/No match.*Earlier Hackmera startup · v008.*Empty software file/s)
      assert.doesNotMatch(report,/DESELECTED|MYNAME|SECRET|PRIVATE|50–74|Stopped at|restore 3|File 3|00120000|\.jpg/)
      await layout('report')
      const [download]=await Promise.all([p.waitForEvent('download'),p.click('#save')])
      assert.equal(await readFile(await download.path(),'utf8'),report)
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
      await p.click('#copy')
      assert.equal(await p.evaluate(()=>window.copied),report)
      await step(2)
      await p.locator('#panel-2 .chips label').nth(1).click()
      await step(4)
      assert.doesNotMatch(await p.textContent('#report'),/Kodak restore 1|Copied from another/)
      await p.click('#clear')
      await p.click('#reset')
      await step(4)
      assert.ok(await p.isVisible('#empty'))
      assert.equal(await p.locator('.picker li').count(),0)
      assert.equal(await p.locator('input:checked').count(),0)
      assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0)
      assert.deepEqual(requests,[],'Page contacted a server during checks')
      assert.deepEqual(errors,[])
      console.log('PASS',engine.name(),base,'5 steps, '+sizes.length+' widths, two restores, Other, privacy, copy/save, reset, no follow-up requests')
    }finally{await browser.close()}
  }
}finally{service?.httpServer.close()}
