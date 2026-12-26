import {decodeConfig,fileList,readDirectory,startup} from './card.js'
import {checkDestination,compareFiles,installerName,readText,withCardLock,writeChecked} from './kit.js'
import {grant,validModule} from './maintenance.js'

const settings='HACKMERA.DAT',log='HACKLOG.TXT',intro='HMINTRO.DAT'
const changed='The drive changed. Choose the camera drive again in step 1 and check the sensor.'
const moveOld='Move the old Hackmera files to your computer first. Keep the photo folders on the camera.'

export function directIssue(card,target){
 if(!card?.dir)return card?'Chrome opened this folder for reading only. Use the ZIP to copy the files yourself.':'Connect the camera in step 1 for direct transfer, or use the ZIP.'
 if(card.isBackup)return 'This is a backup folder. Choose the camera drive containing DCIM in step 1.'
 if(!card.hasDCIM)return 'For direct transfer, choose the camera drive containing DCIM in step 1.'
 if(card.installed||card.pending||card.staged||card.restore)return 'Check the existing update before copying anything. Never combine installers.'
 if(target&&((card.family==='early'&&target!=='v008')||[card.target,card.config?.target].some(v=>v&&v!==target)))
  return 'The sensor selection conflicts with the files on this card. Check the sensor before continuing.'
 const names=card.systemFiles.map(([name])=>name.toUpperCase())
 if(names.includes('HACK.BIN')||names.includes(settings)&&!card.config?.target||
    names.includes(log)&&!startup(card.report).boot||new Set(names).size!==names.length)return moveOld
 return ''
}

// After restoring Kodak, a card can still contain the previous settings and
// startup log. Save replaced files together, outside the camera's search path.
// In particular an old Ready line must never count as a new successful boot.
async function previousFiles(card,files){
 const previous=new Map()
 for(const [path,file] of card.systemFiles){
  const name=path.toUpperCase()
  if(name!==log&&!Object.hasOwn(files,name))continue
  if(file.size>({[log]:4096,[settings]:9504,[intro]:204812}[name]||0))throw Error(moveOld)
  const data=new Uint8Array(await file.arrayBuffer())
  if(name===intro&&new TextDecoder().decode(data.slice(0,4))!=='HMA1')throw Error(moveOld)
  previous.set(name,data)
 }
 return previous
}

// Called with a locally generated pack(). Only the single verified installer
// may be made bootable. Normal sync and update paths never get this ability.
export async function copyInstaller(original,target,{install,release},progress){
 const entries=Object.entries(install)
 const updates=entries.filter(([n])=>n.startsWith('JH_'))
 const files=entries.filter(([n])=>!n.startsWith('JH_'))
 if(updates.length!==1||files.some(([name])=>!['HACK.BIN',settings,intro].includes(name))||
    !await installerName(target,...updates[0])||decodeConfig(install[settings]).target!==target||
    !await validModule(install['HACK.BIN'],target,release))throw Error('The installer could not be verified. Reload Hackmera.')
 const [update,image]=updates[0]
 const {dir}=original
 return withCardLock(async()=>{
  progress('Checking the camera drive…')
  const card=await readDirectory(dir)
  const issue=directIssue(card,target)
  if(issue)throw Error(issue)
  if(!await grant(dir)||card.link!==original.link||card.report!==original.report||card.family!==original.family||
     card.config?.hash!==original.config?.hash||fileList(card.backup)!==fileList(original.backup)||
     fileList(card.systemFiles)!==fileList(original.systemFiles))throw Error(changed)

  const previous=await previousFiles(card,install)
  // A temporary random token protects writes and cleanup if a drive is
  // unplugged and another drive appears at its mount point during the copy.
  const token=crypto.randomUUID(),folder='HM'+token.slice(0,6).toUpperCase(),marker=folder+'.TMP'
  const names=await checkDestination(dir)
  if(names.includes(folder)||names.includes(marker)||[...files.map(([n])=>n),log].some(n=>names.includes(n)!==previous.has(n)))throw Error(changed)
  const guard=async()=>{
   if(await readText(dir,marker)!==token)throw Error(changed)
  }
  const touched=[]
  let marked=false
  try{
   await writeChecked(dir,marker,new TextEncoder().encode(token),true)
   marked=true
   if(previous.size){
    progress('Saving previous Hackmera settings and startup files…')
    await guard()
    const archive=await dir.getDirectoryHandle(folder,{create:true})
    for(const [name,data] of previous)await writeChecked(archive,name,data,true)
    await compareFiles(dir,previous)
    await guard()
    if(previous.has(log)){
     touched.push(log)
     await dir.removeEntry(log)
    }
   }
   for(const [name,data] of files){
    progress(name===settings?'Copying and checking settings and film simulations…':name===intro?'Copying and checking the startup animation…':'Copying and checking Hackmera…')
    const current=await checkDestination(dir)
    if(current.includes(name)!==previous.has(name))throw Error(changed)
    await guard()
    touched.push(name)
    await writeChecked(dir,name,data,true)
   }
   progress('Copying and checking the camera update…')
   await compareFiles(dir,files)
   if((await checkDestination(dir)).includes(log))throw Error(changed)
   await guard()
   touched.push(update)
   await writeChecked(dir,update,image,true)
   await compareFiles(dir,entries)
   await checkDestination(dir,update)
   await guard()
   await dir.removeEntry(marker)
   return previous.size?folder:null
  }catch(error){
   // Roll back our own files in reverse order, starting with the updater.
   // If the drive disappeared, never attempt removal on another drive.
   if(marked)try{
    for(const name of touched.reverse()){
     await guard()
     if(previous.has(name))await writeChecked(dir,name,previous.get(name),true)
     else await dir.removeEntry(name).catch(e=>{if(e.name!=='NotFoundError')throw e})
    }
    await guard()
    await dir.removeEntry(marker)
   }catch{
    throw Error('Keep the camera off. The copy was interrupted. Move any JH_ file and incomplete Hackmera files off the card before retrying.'+(previous.size?' Check '+folder+' for saved files.':''))
   }
   if(!touched.length||error instanceof DOMException)throw error
   throw Error('The copy failed verification. The new installer was removed. Check the camera drive or use the manual ZIP.')
  }
 })
}
