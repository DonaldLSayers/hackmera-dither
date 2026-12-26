import {el,button,icon} from './ui.js'
import {backupLabel} from './backup.js'

const text=(...parts)=>el('p',{},...parts)
const hint=(...parts)=>el('p',{className:'fineprint'},...parts)
function instruction(symbol,copy){
 return el('li',{},icon(symbol),el('span',{},copy))
}

// The card may already hold a newer module than the one in the last
// startup log. Only a new startup can complete the final step.
export function updateGuide({stage,version,saved,phase,blocked,reason,failed,progress,actions,media,download}){
 const done=stage>4
 const list=el('ol',{className:'camera-timeline',id:'update-steps',ariaLabel:'Software update'})
 const step=(title,...content)=>{
  const n=list.children.length+1
  const li=el('li',{className:'step'+(stage>n?' complete':'')},el('h2',{tabIndex:-1},title),...content)
  if(stage===n)li.setAttribute('aria-current','step')
  list.append(li)
  return li
 }
 const backup=step('Save a media backup')
 if(stage===1){
  backup.append(text('Save your photos and videos in one ZIP. It includes RAW photos and any pictures copied from internal memory.'),hint(media))
  if(!actions.busy)backup.append(button(backupLabel,actions.download,'Download','primary'))
 }else if(stage===2){
  if(download)backup.append(el('output',{className:'success',role:'status'},download.message))
  else backup.append(hint('No photos or videos on the card. You can install the update now.'))
  if(download&&!actions.busy)backup.append(button('Download again',actions.download,null,'muted'))
 }else{
  backup.append(hint(saved.finish?.media==='empty'?'No photos or videos on the card.':
   saved.finish?.media==='zip'?'Photo and video ZIP prepared.':
   'Your photos and videos stay on the card.'))
 }
 const write=step(stage>2?'Update the card':'Install Hackmera '+version,stage>2?hint('Hackmera '+version+' is on the card. Your date, time, settings and film simulations stay in place.'):
  text('Keep USB-C connected. Hackmera will copy the new software and check that the camera saved it correctly.'))
 if(reason&&stage<=2)(stage===1?backup:write).append(el('output',{className:failed?'caution':'',role:'status'},reason))
 if(progress!=null&&actions.busy&&stage===1)backup.append(el('progress',{value:progress,max:100,ariaLabel:'Photo and video backup'}),button('Cancel backup',actions.cancel,null,'muted'))
 if(stage===2&&!actions.busy)write.append(button('Install update',actions.start,'HardDrive','primary'))
 if(stage<=2&&!actions.busy)(stage===1?backup:write).append(button('Update later',actions.later,null,'muted'))
 const unplug=step('Disconnect USB-C')
 if(stage===3&&actions.busy)unplug.append(hint('A transfer is in progress. Keep USB-C connected.'))
 else if(stage===3&&!blocked&&(!phase||phase==='unplug')){
  unplug.append(text('Once your computer finishes writing the update, unplug USB-C. Leave the card inside.'))
 }else if(stage===3&&phase==='previous'&&!blocked){
  unplug.append(el('output',{className:'caution',role:'status'},'The camera still reports the previous version. The update is on the card.'),
   text('Unplug USB-C and turn the camera off and back on before reconnecting.'))
 }else if(stage<3)unplug.append(hint('Wait for the transfer to finish first.'))
 const verify=step(done?'Update complete':'Restart and reconnect')
 if(done){
  verify.append(el('output',{className:'success',role:'status'},'Up to date · Hackmera '+version+' started successfully.'+(actions.applied?' Your saved settings loaded.':'')),
   button('Done',actions.done,'Check','primary'))
 }else if(stage<4){
  verify.append(hint('Start the camera with the card inside. Reconnect USB-C when the usual menu or photo screen appears.'))
 }else{
  verify.append(el('ul',{className:'restart-actions'},
   instruction('Camera','Turn the camera on. Wait for the usual menu or photo screen.'),
   instruction('Usb','Plug USB-C back in. Keep this page open while Hackmera checks the new startup.')),
   hint('The update loads from the card. There’s no Upgrade screen on the camera.'))
 }
 if(phase&&!done){
  const active=stage===3?unplug:verify
  if(blocked)active.append(text('Chrome needs permission to check the camera drive.'),
   button('Allow camera access',actions.reconnect,'FolderOpen','primary'))
  else if(phase==='different')active.append(el('output',{className:'caution',role:'status'},'A different card is connected. Reconnect the original card to confirm the update.'))
  else if(phase==='unavailable')active.append(el('output',{className:'caution',role:'status'},'The startup record is unavailable. Waiting for the camera drive to be ready.'))
  else if(stage===4)active.append(el('p',{className:'waiting-status',role:'status'},'Waiting for Hackmera '+version+' to start…'))
  verify.append(button('Leave update guide',actions.leave,null,'muted'))
 }
 return list
}
