import {$,el,button,icon} from './ui.js'

const text=(...parts)=>el('p',{},...parts)
const hint=(...parts)=>el('p',{className:'fineprint'},...parts)
function instruction(symbol,copy){
 return el('li',{},icon(symbol),el('span',{},copy))
}

// The card may already hold a newer module than the one in the last
// startup log. Only a new startup can complete the final step.
export function updateGuide({stage,version,saved,offline,reason,failed,progress,actions}){
 const verified=stage>2,done=stage>4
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
 const restart=step('Restart to finish')
 if(done)restart.append(hint('The camera restarted.'))
 else if(stage<3)restart.append(text('After the update is verified, disconnect in Hackmera, eject the drive and restart the camera with the card inside.'))
 else{
  if(!offline)restart.append(button('Disconnect camera',()=>$('disconnect').click(),'X','primary'))
  const instructions=el('ul',{className:'restart-actions'})
  if(stage===3)instructions.append(instruction('HardDrive','Eject the camera drive on your computer, then unplug USB-C.'))
  instructions.append(instruction('Camera','Leave the card inside. Turn the camera on and wait for the usual menu or photo screen.'))
  restart.append(instructions,hint('This update runs from the card. There’s no Upgrade screen or progress percentage on the camera.'))
 }
 const verify=step(done?'Update complete':'Reconnect and confirm')
 if(done){
  verify.append(el('output',{className:'success',role:'status'},'Up to date · Hackmera '+version+' started successfully.'+(actions.applied?' Your saved settings loaded.':'')),
   button('Done',actions.done,'Check','primary'))
 }else{
  verify.append(text('Plug USB-C back in. Keep this page open while Hackmera reconnects and checks which version started.'))
  if(offline)verify.append(button('Reconnect now',actions.reconnect,'Usb','secondary'),
   hint('If Chrome asks for permission, allow access to the same camera drive.'),button('Leave update guide',actions.leave,null,'muted'))
 }
 return list
}
