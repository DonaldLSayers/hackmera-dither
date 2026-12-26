import {$,el,button,icon} from './ui.js'

const text=(...parts)=>el('p',{},...parts)
const hint=(...parts)=>el('p',{className:'fineprint'},...parts)
function instruction(symbol,copy){
 return el('li',{},icon(symbol),el('span',{},copy))
}

// The card may already hold a newer module than the one in the last
// startup log. Only a new startup can complete the final step.
export function updateGuide({stage,version,saved,phase,blocked,reason,failed,progress,actions}){
 const verified=stage>2,done=stage>5
 const list=el('ol',{className:'camera-timeline',id:'update-steps',ariaLabel:'Software update'})
 const step=(title,...content)=>{
  const n=list.children.length+1
  const li=el('li',{className:'step'+(stage>n?' complete':'')},el('h2',{tabIndex:-1},title),...content)
  if(stage===n)li.setAttribute('aria-current','step')
  list.append(li)
  return li
 }
 const folder=saved.backupDir?.name
 const backup=step('Back up your camera')
 if(stage===1){
  backup.append(text('Save your photos, videos, settings and current software on this computer. Hackmera will check every file before starting the update.'))
  if(!actions.busy){
   if(folder){
    backup.append(hint('Backup folder · ',el('strong',{},folder)),button('Back up and update',actions.start,'Download','primary'),
     button('Change folder',actions.folder,null,'muted'))
   }else{
    backup.append(button('Choose backup folder',actions.folder,'FolderOpen','primary'),
     hint('Choose a folder outside the camera drive to start. Future updates will run automatically using this folder. You can turn them off in Overview.'))
   }
  }
 }else{
  const backupName=saved.finish?.backup||saved.last
  backup.append(hint(backupName&&folder?'Verified backup in '+folder+' · '+backupName:
   verified?'The update is already on this card.':'Backup verified.'))
 }
 const write=step(stage>2?'Update the card':'Install Hackmera '+version,stage>2?hint('Hackmera '+version+' is on the card. Your settings and film simulations stay in place.'):
  text('Keep USB-C connected. Hackmera will copy the new software and check that the camera saved it correctly.'))
 if(reason&&stage<=2)(stage===1?backup:write).append(el('output',{className:failed?'caution':'',role:'status'},reason))
 if(progress!=null&&actions.busy&&stage===1)backup.append(el('progress',{value:progress,max:100,ariaLabel:'Checking backup'}),button('Cancel backup',actions.cancel,null,'muted'))
 if(stage===1&&!actions.busy)backup.append(button('Update later',actions.later,null,'muted'))
 const disconnect=step('Disconnect from Hackmera')
 if(stage===3){
  disconnect.append(text('Keep the cable plugged in for now. Disconnecting here pauses the app and keeps your saved link.'),
   button('Disconnect camera',()=>$('disconnect').click(),'X','primary'))
 }else disconnect.append(hint(stage>3?'Disconnected from the app. Your camera link is saved.':'Wait for the copy to finish before disconnecting.'))
 const eject=step('Eject the camera drive')
 if(stage===4&&!blocked&&phase==='eject'){
  eject.append(text('In your computer’s file manager, click Eject beside the camera drive. Wait for the drive to disappear before unplugging USB-C.'),
   el('div',{className:'eject-example'},icon('HardDrive'),el('strong',{},saved.dir.name),icon('Eject')),
   hint('This guide will move on when the drive disappears.'))
 }else if(stage===4&&phase==='previous'&&!blocked){
  eject.append(el('output',{className:'caution',role:'status'},'The camera still reports the previous version. The update is on the card.'),
   text('Eject the drive again, unplug USB-C and turn the camera off and back on before reconnecting.'))
 }else if(stage<4)eject.append(hint('Use Eject in your file manager, then unplug USB-C.'))
 else if(stage>4)eject.append(hint(done?'Drive disconnected.':'The camera drive is no longer available.'))
 const verify=step(done?'Update complete':'Restart and reconnect')
 if(done){
  verify.append(el('output',{className:'success',role:'status'},'Up to date · Hackmera '+version+' started successfully.'+(actions.applied?' Your saved settings loaded.':'')),
   button('Done',actions.done,'Check','primary'))
 }else if(stage<5){
  verify.append(hint('Start the camera with the card inside. Reconnect USB-C when the usual menu or photo screen appears.'))
 }else{
  verify.append(el('ul',{className:'restart-actions'},
   instruction('Usb','Unplug USB-C and leave the card inside.'),
   instruction('Camera','Turn the camera on. Wait for the usual menu or photo screen.'),
   instruction('Usb','Plug USB-C back in. Keep this page open while Hackmera checks the new startup.')),
   hint('The update loads from the card. There’s no Upgrade screen on the camera.'))
 }
 if(phase&&!done){
  const active=stage===4?eject:verify
  if(blocked)active.append(text('Chrome needs permission to check the camera drive.'),
   button('Allow camera access',actions.reconnect,'FolderOpen','primary'))
  else if(phase==='different')active.append(el('output',{className:'caution',role:'status'},'A different card is connected. Reconnect the original card to confirm the update.'))
  else if(phase==='unavailable')active.append(el('output',{className:'caution',role:'status'},'The startup record is unavailable. Waiting for the camera drive to be ready.'))
  else if(stage===5)active.append(el('p',{className:'waiting-status',role:'status'},'Waiting for Hackmera '+version+' to start…'))
  verify.append(button('Leave update guide',actions.leave,null,'muted'))
 }
 return list
}
