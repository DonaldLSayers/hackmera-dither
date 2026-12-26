import '@fontsource-variable/inter/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import './install.css'
import {$,el,button,dialog,close,icon} from './ui.js'

$('hardware-info').onclick=()=>dialog('Does my Charmera support RAW?',
 el('p',{},'Charmeras can look identical but use different image sensors. Extra detail, RAW and the single USB shot all need the original image from the sensor.'),
 el('p',{},el('strong',{},'Earlier cameras (SP140A)'),' support all three features. Hackmera uses v008 for these cameras, even if they came with v006.'),
 el('p',{},el('strong',{},'Later cameras (OV9732)'),' use the experimental v012 build. It uses standard JPEG capture and can’t yet read the raw image from this sensor.'),
 el('p',{},'To check yours, choose ',el('strong',{},'Connect camera'),' in Chromium. Hackmera can recognise the earlier sensor from an unedited JPEG taken with the original Kodak software. If the check is inconclusive, don’t guess the version.'),
 button('Got it',close,null,'primary'))

// Check the actual folder picker as well as the browser family. Mobile and
// embedded versions can advertise Chromium without access to a USB drive.
const chromium=navigator.userAgentData?.brands?.some(b=>b.brand==='Chromium')||
 /\b(?:Chromium|Chrome|HeadlessChrome)\//.test(navigator.userAgent)
const supported=chromium&&window.isSecureContext&&typeof window.showDirectoryPicker==='function'
// A stylesheet request can fail independently of the scripts. Retry once
// before opening the editor or showing a transfer with missing layout cues.
async function loadApp(){
 const styled=()=>getComputedStyle(document.documentElement).getPropertyValue('--paper')
 for(const link of document.querySelectorAll('link[rel="stylesheet"]')){
  // Chromium can leave link.sheet set even after a failed request.
  if(styled()||link.disabled)continue
  const retry=link.cloneNode()
  const url=new URL(link.href)
  url.searchParams.set('retry','1')
  retry.href=url.href
  await new Promise((ok,fail)=>{
   retry.onload=ok;retry.onerror=fail
   link.replaceWith(retry)
  })
 }
 if(!styled())throw Error('Missing layout styles')
 return import('./app.js')
}
if(supported){
 loadApp().catch(()=>{
  dialog('Hackmera could not load',el('p',{},'Check your internet connection and reload the app.'),
   button('Reload',()=>location.reload(),null,'primary'))
 })
}else{
 // Keep the feature list and recovery instructions readable. The editor,
 // storage, drive access and firmware builder are never started here.
 document.title='Chromium required · Hackmera'
 $('install-index').hidden=true
 for(const step of document.querySelectorAll('#install-steps>li:not(:first-child)'))step.hidden=true
 $('wizard').classList.add('unsupported')
 $('manual').hidden=document.querySelector('.skip').hidden=true
 document.querySelector('.install-heading h1').textContent='Chromium required'
 document.querySelector('.connection h2').textContent='Open Hackmera on your computer'
 document.querySelector('.connection p').textContent='Use desktop Chromium or Google Chrome to open Hackmera.'
 document.querySelector('.connection .fineprint').textContent='You can still read the features or open Restore for instructions.'
 $('restore-work').hidden=true
 $('restore-overview').open=true
 const restoreLink=document.querySelector('nav a[href="#restore"]')
 const instructions=()=>{
  const restore=location.hash==='#restore'
  $('page-install').hidden=restore
  $('page-restore').hidden=!restore
  if(restore)restoreLink.setAttribute('aria-current','page')
  else restoreLink.removeAttribute('aria-current')
 }
 instructions()
 window.addEventListener('hashchange',instructions)
 $('restore-wizard').append(button('Get the link for Chromium',()=>show(),'Copy','primary'))
 $('choose-card').replaceChildren(icon('Copy'),'Get the link for Chromium')
 const show=()=>{
  const restore=location.hash==='#restore'
  const link=el('input',{type:'text',readOnly:true,ariaLabel:'Hackmera link',value:location.origin+location.pathname+(restore?'#restore':'')})
  link.onclick=()=>link.select()
  const copy=button('Copy link',async()=>{
   try{
    await navigator.clipboard.writeText(link.value)
    copy.replaceChildren(icon('Check'),'Link copied')
   }catch{
    link.focus()
    link.select()
    copy.textContent='Copy the selected link'
   }
  },'Copy','primary')
  dialog('Open Hackmera in Chromium',
   el('p',{},'Hackmera supports desktop Chromium browsers for reading the camera card, verifying installation files and syncing settings.'),
   el('p',{},'Copy this link and open it in desktop Chromium or Google Chrome.'),
   link,copy,button(restore?'Read restore instructions':'View features',close,null,'muted'))
 }
 $('connect').onclick=$('choose-card').onclick=show
 for(const a of document.querySelectorAll('header a[href^="#"]'))if(!['#restore','#install'].includes(a.hash))a.onclick=e=>{e.preventDefault();show()}
 show()
}
