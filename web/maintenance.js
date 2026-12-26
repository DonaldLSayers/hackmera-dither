import {readDirectory,sameCard,fileList} from './card.js'
import {hash,compatibleLoader,completedInstaller,withCardLock,readText,writeChecked,checkDestination as checkDrive,packRestore,compareFiles} from './kit.js'

const marker='HMLINK.ID'
const access={mode:'readwrite'}
const version=v=>/^\d{1,3}\.\d{1,3}\.\d{1,3}(-dev)?$/.test(v)?
 v.split('-')[0].split('.').reduce((n,s)=>n*1000+Number(s),0)*2+Number(!v.endsWith('-dev')):null
export const supportsPairedDelete=card=>card.target==='v008'&&version(card.version)>=version('0.2.6-dev')
export async function release(target){
 if(!['v008','v012'].includes(target))throw Error('Unknown camera hardware.')
 const response=await fetch('/kit/manifest.json',{cache:'no-store'})
 if(!response.ok)throw Error('Couldn’t check for updates. Check your connection.')
 const entry=(await response.json())[target]
 if(version(entry?.version)==null||!/^[a-f0-9]{64}$/.test(entry.sha256)||!await compatibleLoader(target,entry.loader))throw Error('This release does not match the installed camera software. Reload Hackmera to check again.')
 return entry
}
// The log describes the last boot. The module on the card may be newer,
// belong to a different camera or have been replaced with a custom build.
export function software(card,entry){
 if(!card?.installed||!entry||card.config?.target!==card.target)return 'unknown'
 const current=version(entry.version),boot=version(card.version)
 if(current==null||boot==null||boot>current)return 'unknown'
 if(card.moduleHash===entry.sha256){
  if(boot<current)return 'restart'
  return card.settingsApplied===false?'settings':'current'
 }
 const previous=entry.previous?.[card.moduleHash]
 return previous===card.version&&boot<current?'available':'unknown'
}
function verified(card,entry){
 if(!['available','current','settings'].includes(software(card,entry)))throw Error('This camera software could not be verified. No automatic changes were made.')
}
export async function grant(dir,prompt=false){
 if(!dir)return false
 return await dir.queryPermission(access)==='granted'||prompt&&await dir.requestPermission(access)==='granted'
}
export async function fresh(original){
 const next=await readDirectory(original.dir)
 if(!sameCard(original,next))throw Error('The card changed or was disconnected. Refresh it before continuing.')
 return next
}
export function linkedIdentity(value){
 return /^Hackmera [a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
}
export async function pair(original,entry){
 if(!original.installed||!original.dir)throw Error('Choose the top level of the camera drive after Hackmera has started successfully.')
 if(!await grant(original.dir))throw Error('Choose the camera again and allow Chrome to edit its files.')
 return withCardLock(async()=>{
  const card=await fresh(original)
  if(software(card,entry)==='unknown')throw Error('This software does not match a supported release. Open the drive read-only to inspect it.')
  if(card.link!==null&&!linkedIdentity(card.link))throw Error('The link file on this card is unreadable. It has been left untouched.')
  if(!card.link){
   const id='Hackmera '+crypto.randomUUID()
   await writeChecked(card.dir,marker,new TextEncoder().encode(id),true)
   card.link=id
  }
  return fresh(card)
 })
}
export function assertLinked(card){
 if(!card.installed||!linkedIdentity(card.link)||!card.dir)throw Error('Link this camera before managing it.')
}
export async function cleanup(original,entry){
 assertLinked(original)
 if(!original.pending||['restart','unknown'].includes(software(original,entry)))return original
 return withCardLock(async()=>{
  const card=await fresh(original)
  const name=await completedInstaller(card)
  if(!name)return card
  if(!await grant(card.dir)||await readText(card.dir,marker)!==card.link)throw Error('Reconnect the linked camera to finish cleanup.')
  await card.dir.removeEntry(name)
  const after=await fresh(card)
  if(after.pending)throw Error('An update file is still present. Check the drive before syncing.')
  return after
 })
}
export async function checkDestination(camera,dest){
 if(!dest||await dest.isSameEntry(camera)||await camera.resolve(dest)!==null||await dest.resolve(camera)!==null)
  throw Error('Choose a separate backup folder on your computer, outside the camera drive.')
 if(await readText(dest,'HACKLOG.TXT')!==null)throw Error('Choose a folder on your computer, separate from a camera card.')
}
const allFiles=card=>[...card.backup,...card.systemFiles]
function inventory(files){
 return JSON.stringify(files.map(([p,f])=>[p,f.size,f.lastModified]).sort((a,b)=>a[0].localeCompare(b[0])))
}
const check=signal=>signal?.throwIfAborted()
export const chunkSize=1048576
export const cardKey=card=>hash(new TextEncoder().encode(card.link))
export async function copyAndVerify(root,path,file,advance,signal){
 const parts=path.split('/')
 if(parts.some(p=>!p||p==='.'||p==='..'||/[\\:\0]/.test(p)))throw Error('Invalid file path. Backup stopped.')
 const name=parts.pop()
 for(const sub of parts)root=await root.getDirectoryHandle(sub,{create:true})
 try{
  await root.getFileHandle(name)
  throw Error('A file named '+name+' already exists. Nothing was replaced.')
 }catch(e){if(e.name!=='NotFoundError')throw e}
 const out=await root.getFileHandle(name,{create:true})
 if((await out.getFile()).size)throw Error('The destination changed. Copy stopped.')
 const stream=await out.createWritable({mode:'exclusive'})
 try{
  for(let offset=0;offset<file.size;offset+=chunkSize){
   check(signal)
   const chunk=await file.slice(offset,offset+chunkSize).arrayBuffer()
   await stream.write(chunk)
   advance(chunk.byteLength)
  }
  await stream.close()
 }catch(e){await stream.abort().catch(()=>{});throw e}
 const copy=await out.getFile()
 if(copy.size!==file.size)throw Error('The copy of '+name+' was cut short. Check the destination.')
 const digests=[]
 for(let offset=0;offset<file.size;offset+=chunkSize){
  check(signal)
  const part=f=>f.slice(offset,offset+chunkSize).arrayBuffer().then(hash)
  const [a,b]=await Promise.all([part(file),part(copy)])
  if(a!==b)throw Error('Could not verify the copy of '+name+'. Check the destination.')
  digests.push(a)
  advance(Math.min(chunkSize,file.size-offset))
 }
 return digests
}
async function archive(card,dest,progress,signal,entry){
 await checkDestination(card.dir,dest)
 if(!await grant(dest))throw Error('Allow access to the backup folder to continue.')
 const files=allFiles(card)
 if(new Set(files.map(([p])=>p.toUpperCase())).size!==files.length)throw Error('Duplicate file names. Backup stopped.')
 const total=files.reduce((n,[,f])=>n+2*f.size,0)
 const now=new Date()
 const local=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,19)
 const name='Hackmera '+local.replace('T',' ').replaceAll(':','-')+' '+crypto.randomUUID().slice(0,6)
 const folder=await dest.getDirectoryHandle(name,{create:true})
 let done=0,last=-1
 const advance=n=>{
  done+=n
  const percent=Math.floor(done/total*100)
  if(last!==percent){last=percent;progress('Backing up and checking files',percent)}
 }
 const chunks=Object.create(null)
 for(const [path,file] of files){
  check(signal)
  chunks[path]=await copyAndVerify(folder,path,file,advance,signal)
 }
 check(signal)
 const snapshot=await fresh(card)
 if(snapshot.pending||inventory(allFiles(snapshot))!==inventory(files))throw Error('The camera files changed during backup. Try again.')
 // A second backup can happen before the first reboot into new software.
 // Describe the module actually copied and keep the last startup separate.
 const version=entry?.sha256===card.moduleHash?entry.version:entry?.previous?.[card.moduleHash]||card.version
 const receipt=JSON.stringify({target:card.target,version,bootVersion:card.version,moduleHash:card.moduleHash,
  saved:new Date().toISOString(),source:await cardKey(card),
  files:files.map(([path,f])=>[path,f.size]),chunks},null,2)
 await writeChecked(folder,'backup.json',new TextEncoder().encode(receipt),true)
 return name
}
async function moduleBytes(card,entry){
 verified(card,entry)
 const response=await fetch('/kit/'+card.target+'.arm',{cache:'no-store'})
 if(!response.ok)throw Error('Could not download the update. Try again.')
 const data=new Uint8Array(await response.arrayBuffer())
 if(!await validModule(data,card.target,entry))throw Error('The update failed verification. The card was left unchanged.')
 return data
}
export async function validModule(data,target,entry){
 if(data.length!==65536||await hash(data)!==entry.sha256)return false
 const strings=new TextDecoder().decode(data).split('\0')
 return strings.includes(target)&&strings.includes(entry.version)
}
async function replaceModule(card,next,{restore=false,signal}){
 const previous=new Uint8Array(await (await (await card.dir.getFileHandle('HACK.BIN')).getFile()).arrayBuffer())
 if(await hash(previous)!==card.moduleHash||await readText(card.dir,marker)!==card.link)throw Error('The camera card changed. Transfer stopped.')
 check(signal)
 try{
  await writeChecked(card.dir,'HACK.BIN',next)
  return previous
 }catch(e){
  // A failed close normally leaves the old file in place. Only attempt
  // recovery on the same linked drive, never after a device switch.
  let restored=false
  try{
   if(await readText(card.dir,marker)===card.link&&(await readText(card.dir,'HACKLOG.TXT'))?.trim()===card.report){
    const file=await (await card.dir.getFileHandle('HACK.BIN')).getFile()
    if(await hash(await file.arrayBuffer())!==card.moduleHash)await writeChecked(card.dir,'HACK.BIN',previous)
    restored=true
   }
  }catch{}
  if(restore)throw Error(restored?'Couldn’t prepare the restore. The previous camera software is still in place.':
   'Keep the camera off. Use the manual ZIP to replace both restore files before restarting.')
  throw Error(restored?'Update failed. The previous version is in place. Try the update again.':
   'Update interrupted. Keep the camera off. Check the drive and replace HACK.BIN with the matching card module before restarting.')
 }
}
// Only the separate full-backup tool writes to a folder on the computer.
// It never installs software or retains a grant for later transfers.
export async function fullBackup(original,dest,progress,signal,entry){
 assertLinked(original)
 return withCardLock(async()=>{
  check(signal)
  const card=await fresh(original)
  if(card.pending)throw Error('Resolve the pending update or restore before backing up.')
  return archive(card,dest,progress,signal,entry)
 })
}

// Called only from the Install update button. Replace the SD module alone.
export async function installUpdate(original,{download,known,progress,signal}){
 assertLinked(original)
 return withCardLock(async()=>{
  check(signal)
  const card=await fresh(original)
  if(card.pending)throw Error('An update or restore file is on the card. Resolve it before continuing.')
  // A download belongs to this connection only. Reject a changed drive
  // even if the card was empty when the update guide opened.
  if(original.mediaFiles.length&&download?.card!==original)throw Error('Back up the photos and videos on this camera first.')
  // A verified rollback rewrites HACK.BIN with its original bytes and a new
  // timestamp. fresh() already checked the module hash. The ZIP covers media.
  if(inventory(original.mediaFiles)!==inventory(card.mediaFiles))throw Error('Camera files changed. Refresh the card and start the update again.')
  const entry=await release(card.target)
  if(software(card,entry)!=='available'||entry.sha256!==known.sha256)throw Error('The software version changed. Refresh the camera first.')
  if(!await grant(card.dir))throw Error('Allow write access to the camera before updating.')
  const next=await moduleBytes(card,entry)
  const before=await fresh(card)
  if(before.pending||inventory(allFiles(card))!==inventory(allFiles(before)))throw Error('The card changed after backup. Update stopped.')
  progress('Writing and verifying Hackmera '+entry.version)
  await replaceModule(card,next,{signal})
  const after=await readDirectory(card.dir)
  if(!after.installed||after.pending||after.link!==card.link||after.moduleHash!==entry.sha256)
   throw Error('Could not confirm the update. Check the card before restarting.')
  return after
 })
}

// This explicit restore command is the only direct transfer that can put
// a bootable update on the card. Ordinary sync and updates cannot call it.
export async function copyRestore(original,kit,{progress,signal}){
 assertLinked(original)
 const entry=await release(original.target)
 if(kit.target!==original.target||!await validModule(kit.module,original.target,entry))
  throw Error('The restore software does not match this camera. Reload Hackmera.')
 const bundle=await packRestore(kit)
 const {name,files}=bundle
 return withCardLock(async()=>{
  check(signal)
  let card=await fresh(original)
  if(software(card,entry)==='unknown')throw Error('The camera software could not be verified. Check the sensor and use the ZIP option.')
  if(!await grant(card.dir))throw Error('Allow Chrome to write to the camera or use the ZIP option.')
  await checkDrive(card.dir)
  // The factory restore uses only the verified public software. If this
  // card needs a newer restore helper, keep the old one in memory until
  // both writes are checked so an interrupted copy can be undone.
  let previous=null
  if(card.moduleHash!==entry.sha256){
   progress('Preparing the camera for restore')
   previous=await replaceModule(card,kit.module,{restore:true,signal})
   card={...card,moduleHash:entry.sha256}
  }
  let writing=false
  try{
   const ready=await fresh(card)
   if(ready.pending)throw Error('An update appeared on the camera. Check the drive before continuing.')
   await checkDrive(card.dir)
   if(await readText(card.dir,marker)!==card.link)throw Error('The camera changed. Check the drive before continuing.')
   check(signal)
   progress('Copying and checking Kodak software')
   writing=true
   await writeChecked(card.dir,name,files[name],true)
   await compareFiles(card.dir,Object.entries(files))
   await checkDrive(card.dir,name)
   await fresh(card)
   check(signal)
  }catch(error){
   // Never undo a write on a different drive. Remove the restore image
   // first, then put the previous helper back on an older camera.
   if(writing)try{
    const after=await fresh(card)
    if(after.updates.length){
     if(after.updates.length!==1||after.updates[0][0].toLowerCase()!==name.toLowerCase())throw Error()
     await card.dir.removeEntry(name)
    }
    await checkDrive(card.dir)
   }catch{
    throw Error('Keep the camera off. The copy could not be checked. Move '+name+' off the card and retry with the manual ZIP.')
   }
   if(previous)try{
    const after=await fresh(card)
    if(after.pending)throw Error()
    await writeChecked(card.dir,'HACK.BIN',previous)
    await fresh(original)
   }catch{
    throw Error('Keep the camera off. Check for update files and copy both files from the manual ZIP before restarting.')
   }
   if(!writing)throw error
   throw Error('The restore file failed verification and was removed. Try the manual ZIP with a card reader.')
  }
  return bundle
 })
}

// A browser read-back can succeed before the operating system has saved the
// directory entry. Recheck the selected drive after requesting write access.
// A completed restore needs a separate user confirmation and two exact files.
export async function clearRestore(original,dir,completed=false){
 const state=completed?'present':'empty'
 const issue=original.restore
 if(issue?.state!==state||!dir||original.warning!==issue.message)throw Error('Read the camera card again.')
 const entry=completed?await release(issue.version):null
 return withCardLock(async()=>{
  const card=await readDirectory(dir)
  if(card.restore?.state!==state||card.restore.name!==issue.name||card.link!==original.link||
     card.report!==original.report||card.config?.hash!==original.config?.hash||fileList(card.backup)!==fileList(original.backup)||
     card.warning!==card.restore.message)
   throw Error('The drive changed. Read the camera card again. Nothing was removed.')
  await dir.getDirectoryHandle('DCIM')
  if(completed){
   const module=await (await dir.getFileHandle('HACK.BIN')).getFile()
   if(module.size!==65536||!await validModule(new Uint8Array(await module.arrayBuffer()),issue.version,entry))
    throw Error('HACK.BIN does not match the current restore package. Nothing was removed.')
   // inspectCard checked the full Kodak image against the known build.
   await checkDrive(dir,issue.name)
  }else if((await (await dir.getFileHandle(issue.name)).getFile()).size!==0)
   throw Error('This file now has data. Nothing was removed.')
  await dir.removeEntry(issue.name)
  if(completed){
   // The update must be gone before removing the module that checks it.
   await checkDrive(dir)
   const after=await readDirectory(dir)
   if(after.link!==card.link||after.report!==card.report||after.pending||
      !await validModule(new Uint8Array(await (await (await dir.getFileHandle('HACK.BIN')).getFile()).arrayBuffer()),issue.version,entry))
    throw Error('The restore image was removed. The card changed, so HACK.BIN was left alone.')
   await dir.removeEntry('HACK.BIN')
  }
  const after=await readDirectory(dir)
  if(after.pending)throw Error('An update remains on the drive. Check the card before starting the camera.')
  if(completed&&(after.link!==card.link||after.systemFiles.some(([name])=>name.toUpperCase()==='HACK.BIN')))
   throw Error('Could not confirm removal of both restore files. Check the camera drive.')
  return after
 })
}
