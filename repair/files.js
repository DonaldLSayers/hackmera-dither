import {checkPhoto, checkSoftware} from './checks.js'

// Keep only summaries after processing. No File objects or names in the report.
export function fileCheck(root, photo, icon, changed){
  const inspect=photo?checkPhoto:checkSoftware
  const files=[]
  let serial=0
  root.className='picker'
  const input=document.createElement('input')
  input.type='file'
  input.multiple=true
  input.hidden=true
  input.accept=photo?'.jpg,.jpeg':'.zip,.bin,.txt'
  const button=document.createElement('button')
  button.className='secondary'
  const list=document.createElement('ul')
  const status=document.createElement('p')
  status.className='hint'
  status.setAttribute('role','status')
  const message=document.createElement('p')
  message.setAttribute('role','status')
  root.append(input,button,list,status,message)
  const pending=()=>files.some(f=>!f.result)
  function render(){
    button.replaceChildren(icon('Plus'),(files.length?'Add more ':'Choose ')+(photo?'JPEGs':'software files'))
    list.replaceChildren()
    for(const entry of files){
      const row=document.createElement('li')
      const detail=document.createElement('div')
      const title=document.createElement('strong')
      title.textContent=entry.name
      const result=document.createElement('p')
      result.textContent=entry.result?.text||'Checking on this device…'
      detail.append(title,result)
      const remove=document.createElement('button')
      remove.append(icon('X'))
      remove.setAttribute('aria-label','Remove '+entry.name)
      remove.onclick=()=>{
        const i=files.indexOf(entry)
        files.splice(i,1)
        message.textContent=''
        render()
        const previous=list.children[Math.min(i,files.length-1)]
        ;(previous?.querySelector('button')||button).focus()
      }
      row.className=entry.result?.caution?'attention':''
      row.append(icon(!entry.result?'Clock':entry.result.caution?'CircleAlert':'CircleCheck'),detail,remove)
      list.append(row)
    }
    const formats=new Set(files.map(e=>e.result?.header).filter(Boolean))
    let hint=''
    if(formats.size===2) hint='The formats differ. Check that the photos came from the same camera before installation.'
    else if(formats.has(624)) hint='Several sensors share this short format. It doesn’t confirm OV9732.'
    else if(formats.has(1424)) hint='This format matches both v006 and v008. It can’t distinguish them.'
    status.textContent=pending()?'Checking files…':files.length?['Checked '+files.length+'.',hint].join(' '):''
    changed()
  }
  async function add(selected){
    const token=serial
    const limit=10-files.length
    const tasks=Array.from(selected).slice(0,limit).map(file=>({file,entry:{name:file.name}}))
    message.textContent=selected.length>limit?'Up to 10 files per section. Extra files were skipped.':''
    files.push(...tasks.map(t=>t.entry))
    render()
    for(const {file,entry} of tasks){
      if(token!==serial)return
      if(!files.includes(entry))continue
      try{entry.result=await inspect(file)}
      catch{entry.result={caution:true,text:'Couldn’t read this file. Try another local copy.'}}
      if(token===serial && files.includes(entry))render()
    }
  }
  button.onclick=()=>input.click()
  input.onchange=()=>{
    const chosen=Array.from(input.files)
    input.value=''
    if(chosen.length)add(chosen)
  }
  return {
    pending,
    answers:()=>files.filter(x=>x.result).map((x,i)=>(photo?'Photo ':'File ')+(i+1)+' — '+x.result.text),
    clear:()=>{serial++;files.length=0;message.textContent='';render()}
  }
}
