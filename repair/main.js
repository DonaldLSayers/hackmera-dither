import './style.css'
import {createElement,LockKeyhole,TriangleAlert,ArrowLeft,ArrowRight,Copy,Download,Check,Plus,X,ChevronDown,Images,FileArchive,Package,CircleCheck,CircleAlert,Clock} from 'lucide'
import camera from '../web/public/install-camera.svg?raw'
import {sections,attempt,readAnswers} from './questions.js'
import {fileCheck} from './files.js'

const icons={LockKeyhole,TriangleAlert,ArrowLeft,ArrowRight,Copy,Download,Check,Plus,X,ChevronDown,Images,FileArchive,Package,CircleCheck,CircleAlert,Clock}
function icon(name){
  const svg=createElement(icons[name])
  svg.setAttribute('aria-hidden','true')
  svg.classList.add('glyph-'+name)
  return svg
}
const $=id=>document.getElementById(id)
const hydrate=root=>root.querySelectorAll('[data-icon]').forEach(i=>i.replaceWith(icon(i.dataset.icon)))
const nav=document.querySelector('nav')
const last=sections.length-1
let page=0, nextAttempt=0
let generation=0

// Reuse the install guide's actual camera and menu, with three more LCD states.
const screens=`<symbol id="blank" viewBox="0 0 200 94"><use href="#shell"/><rect x="43" y="27" width="100" height="50" fill="#141724"/></symbol>
<symbol id="noise" viewBox="0 0 200 94"><use href="#blank"/>
<path fill="#9093a3" d="M43 32h100v8H43zM43 42h100v1H43zM43 46h100v13H43zM43 65h100v4H43z"/>
<path fill="#f3f5db" d="M43 28h100v1H43zM43 34h80v4H43zM43 50h100v3H43zM43 58h100v5H43zM43 66h45v1H43zM43 72h100v4H43z"/>
<path stroke="#496786" stroke-dasharray="4 2 6 3 2 1" stroke-width="2" d="M43 36h100M43 41h100M43 54h100M43 60h100M43 68h100M43 74h100"/></symbol>
<symbol id="view" viewBox="0 0 200 94"><use href="#blank"/>
<g shape-rendering="crispEdges">
<path fill="#88cbe0" d="M59 27h68v50H59z"/><path fill="#fff5c3" d="M69 36h3v-2h6v2h2v7h-2v2h-6v-2h-3z"/>
<path fill="#47767c" d="M59 55h6v-4h5v-4h6v4h6v4h6v-4h6v-5h5v-5h6v-4h6v5h5v6h6v5h5v24H59z"/>
<path fill="#d0d479" d="M59 60h12v-2h11v3h15v3h30v13H59z"/>
<path fill="#4a8955" d="M59 68h18v2h13v-3h10v-4h10v-3h17v17H59z"/>
<path fill="#fff" d="M46 30h8v4h-8zM130 30h9v4h-9z"/></g></symbol>`
document.body.insertAdjacentHTML('afterbegin','<div class="symbols" aria-hidden="true">'+camera.replace('</svg>',screens+'</svg>')+'</div>')
sections.forEach(({name,html,optional},i)=>{
  nav.insertAdjacentHTML('beforeend',`<button aria-controls="panel-${i}"><span class="num">${i+1}</span><span>${name}</span>${optional?'<small>Optional</small>':''}</button>`)
  nav.lastElementChild.onclick=()=>go(i)
  $('steps').insertAdjacentHTML('beforeend',`<section id="panel-${i}" hidden><p class="step">Step ${i+1} of ${sections.length} <span>·</span> ${name}</p>${html}</section>`)
})
hydrate(document)
const panels=[...$('steps').children]
const checks=[fileCheck($('photos'),true,icon,update),fileCheck($('software'),false,icon,update)]
function report(){
  const parts=[]
  for(const [index,el] of panels.slice(0,2).entries()){
    const data=readAnswers(el)
    if(data.length) parts.push([sections[index].name,...data].join('\n'))
  }
  const answer=document.querySelector('[name="restored"]:checked')?.value
  if(answer){
    if(answer==='Yes'){
      for(const [i,row] of [...$('attempts').children].entries()){
        const answers=readAnswers(row)
        parts.push(['Kodak restore '+(i+1),...(answers.length?answers:['No details recalled'])].join('\n'))
      }
    }else parts.push('Tried restoring Kodak software — '+answer)
  }
  const results=checks.flatMap(check=>check.answers())
  if(results.length)parts.push(['Saved files (cannot confirm installed software)',...results].join('\n'))
  return parts.length?['Charmera · Hackmera support report',...parts].join('\n\n'):''
}
function update(){
  generation++
  const busy=checks.some(c=>c.pending())
  $('result').textContent=''
  $('next').disabled=page===last-1 && busy
  $('next').querySelector('span').textContent=page===last-1?
    (busy?'Checking files…':checks.some(c=>c.answers().length)?'Review report':'Skip files and review'):
    'Next · '+sections[page+1]?.name
  for(const [i,button] of [...nav.children].entries()){
    const answered=i===last-1?checks.some(c=>c.answers().length):readAnswers(panels[i]).length>0
    const done=answered&&i!==page
    button.classList.toggle('done',done)
    button.querySelector('.num').replaceChildren(done?icon('Check'):String(i+1))
    button.disabled=busy&&i===last
  }
  if(page!==last)return
  const text=report()
  $('report').textContent=text
  $('empty').hidden=!!text
  $('summary').hidden=!text
}
function go(i,focus=true){
  if(i<0||i>last||(i===last&&checks.some(c=>c.pending())))return
  page=i
  for(const [index,panel] of panels.entries()){
    panel.hidden=i!==index
    if(i===index)nav.children[index].setAttribute('aria-current','step')
    else nav.children[index].removeAttribute('aria-current')
  }
  $('back').hidden=i===0
  $('next').hidden=i===last
  document.title=sections[i].name+' · Charmera check'
  update()
  if(focus){
    panels[i].querySelector('h1').focus({preventScroll:true})
    window.scrollTo(0,0)
  }
}
function numberAttempts(){
  const rows=[...$('attempts').children]
  rows.forEach((row,i)=>{
    row.querySelector('h2').textContent='Restore '+(i+1)
    const remove=row.querySelector('button')
    remove.hidden=rows.length===1
    remove.setAttribute('aria-label','Remove restore '+(i+1))
  })
}
function addAttempt(focus){
  const list=$('attempts')
  list.insertAdjacentHTML('beforeend',attempt('try'+(++nextAttempt)))
  const row=list.lastElementChild
  hydrate(row)
  row.querySelector('button').onclick=()=>{
    const fallback=row.nextElementSibling||row.previousElementSibling
    row.remove()
    numberAttempts()
    fallback?.querySelector('h2').focus()
    update()
  }
  numberAttempts()
  if(focus)row.querySelector('h2').focus()
  update()
}
$('steps').addEventListener('change',({target})=>{
  const field=target.closest('.question')
  if(!field||target.type==='text')return
  const extra=field.querySelector('.extra')
  if(extra){
    extra.hidden=target.value!=='Other'
    if(!extra.hidden){
      extra.firstChild.textContent=field.dataset.label+' · please specify'
      extra.querySelector('input').focus()
    }
  }
  if(target.id.endsWith('-progress')){
    field.parentElement.querySelector('.percentage').hidden=target.value!=='Upgrade stopped below 100%'
  }
  if(target.name==='restored'){
    $('restores').hidden=target.value!=='Yes'
    if(!$('restores').hidden&&!$('attempts').children.length)addAttempt(false)
  }
  update()
})
$('next').onclick=()=>go(page+1)
$('back').onclick=()=>go(page-1)
$('start').onclick=()=>go(0)
$('add').onclick=()=>addAttempt(true)
$('privacy').onclick=()=>$('info').showModal()
$('clear').onclick=()=>$('confirm').showModal()
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog').close())
$('reset').onclick=()=>{
  $('confirm').close()
  $('attempts').replaceChildren()
  $('restores').hidden=true
  for(const el of document.querySelectorAll('input,select')){
    if(el.type==='radio')el.checked=false
    else el.value=''
  }
  for(const extra of document.querySelectorAll('.extra,.percentage'))extra.hidden=true
  for(const details of document.querySelectorAll('details'))details.open=false
  nextAttempt=0
  for(const c of checks)c.clear()
  $('report').textContent=''
  go(0)
}
$('copy').onclick=async()=>{
  const token=generation
  try{
    await navigator.clipboard.writeText($('report').textContent)
    if(token===generation)$('result').textContent='Copied. Paste the report into your conversation.'
  }catch{
    if(token!==generation)return
    window.getSelection().selectAllChildren($('report'))
    $('result').textContent='Report selected. Use Copy on your device, or choose Save as text.'
  }
}
$('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([$('report').textContent],{type:'text/plain;charset=utf-8'}))
  a.download='Charmera-report.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  $('result').textContent='Check your downloads for Charmera-report.txt.'
}
for(const c of checks)c.clear()
go(0,false)
