import {cardId} from './model.js'
import {chooseCard,readDirectory,withoutSimulations} from './card.js'
import {writeCard} from './kit.js'
import {$,el,dialog,drawIcon,canvas,close,toast,download,button} from './ui.js'

export function manage(original,exportFilm,onVerified){
 if(!original?.config)return
 const {films,active,settings}=original.config
 const remove=new Set()
 const editable=original.installed&&!original.pending
 const list=el('div',{className:'manage-list'})
 const summary=el('p',{className:'manage-status',role:'status'})
 const current=()=>withoutSimulations(original,remove)
 function update(){
  const n=remove.size
  summary.textContent=n?n+' pending removal'+(n>1?'s':'')+' · '+(films.length-n)+' will remain.'+
   (settings.remember&&remove.has(active)?' The camera will start with Normal.':''):
   editable?'Select Remove to mark a simulation. Nothing changes until you apply the selection.':
   original.installed&&original.pending?'Remove the completed installer, then choose Refresh card in Install before editing.':'The last startup could not be verified. You can still export individual simulations.'
  apply.disabled=!n
  saveFile.disabled=!n
 }
 for(const f of films){
  const id=cardId(f.id)
  const name=el('strong',{},f.name)
  const label=el('div',{className:'manage-label'},name)
  if(settings.remember&&active===id)label.append(el('small',{},'Last selected'))
  const save=button('PNG',()=>exportFilm(f),'Download','secondary')
  save.title=save.ariaLabel='Export '+f.name+' as PNG'
  const toggle=button('Remove',()=>{
   if(remove.has(id))remove.delete(id)
   else remove.add(id)
   const off=remove.has(id)
   row.classList.toggle('marked',off)
   toggle.textContent=off?'Undo':'Remove'
   toggle.ariaLabel=(off?'Undo removal of ':'Remove ')+f.name
   update()
  },null,'muted')
  toggle.ariaLabel='Remove '+f.name
  toggle.hidden=!editable
  const row=el('div',{className:'manage-row'},drawIcon(canvas(16,16),f.icon),label,save,toggle)
  list.append(row)
 }
 async function finish(fresh,data,ids){
  if(!fresh?.installed||fresh.pending||fresh.target!==original.target||
    fresh.configData.length!==data.length||!data.every((b,i)=>fresh.configData[i]===b))
   throw Error('This card does not match the prepared change. Check HACKMERA.DAT and reconnect.')
  onVerified(fresh,ids)
  close()
  toast('Card verified. '+fresh.config.films.length+' simulations remain. Eject safely before restarting.')
 }
 const apply=button('Apply removals and verify',async()=>{
  const data=current(),ids=new Set(remove)
  const controls=[...$('dialog-content').querySelectorAll('button')]
  for(const item of controls)item.disabled=true
  try{
   if(await original.dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Card write access was not granted.')
   const fresh=await readDirectory(original.dir)
   if(!fresh.installed||fresh.pending||fresh.target!==original.target||fresh.config.hash!==original.config.hash||
     fresh.config.active!==active||JSON.stringify(fresh.config.settings)!==JSON.stringify(settings))
    throw Error('The card changed. Reconnect and review the simulations first.')
   if(!$('modal').open||!list.isConnected)return
   await writeCard(original.dir,{'HACKMERA.DAT':data},original.target)
   await finish(await readDirectory(original.dir),data,ids)
  }finally{for(const item of controls)item.disabled=false;update()}
 },'FolderSync','primary')
 const saveFile=button('Download updated HACKMERA.DAT',()=>{
  const data=current(),ids=new Set(remove)
  download(data,'HACKMERA.DAT','application/octet-stream')
  dialog('Finish the removal',
   el('p',{},'The camera is unchanged until you replace its settings file.'),
   el('ol',{},el('li',{},'Keep a copy of the old HACKMERA.DAT on your computer.'),
    el('li',{},'Replace only HACKMERA.DAT next to DCIM with the downloaded file. Keep its exact name, even if your browser added a number.'),
    el('li',{},'Choose this card again below to verify the change.')),
   button('Verify updated card',async()=>finish(await chooseCard(!original.dir),data,ids),'FolderOpen','primary'),
   button('Back to selection',show))
 },'Download',original.dir?'secondary':'primary')
 function show(){
  update()
  dialog('Film simulations on camera',
   el('p',{},'PNG saves one icon and its settings. Removing a simulation keeps your photos and browser copies. Other simulations and camera settings stay as they are.'),
   list,summary,...(editable?[...(original.dir?[apply]:[]),saveFile]:[]),button('Close without applying',close,null,'muted'))
 }
 show()
}
