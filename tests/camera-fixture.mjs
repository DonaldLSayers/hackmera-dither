// Real Chromium file and directory handles, confined to a disposable
// browser profile. These tests never open a mounted camera or user folder.
export async function cameraFixture(p,platform='Linux'){
 await p.addInitScript(platform=>{
  Object.defineProperty(navigator,'userAgentData',{value:{platform}})
  const root=async name=>(await navigator.storage.getDirectory()).getDirectoryHandle(name,{create:true})
  window.disk=()=>root('camera')
  window.destination=()=>root('backups')
  window.showDirectoryPicker=async options=>{
   if(options.id==='hackmera-originals'&&options.mode==='read')return (await destination()).getDirectoryHandle(window.backupName)
   if(options.mode!=='readwrite')throw Error('Missing write grant')
   return options.id==='hackmera-drive'||window.nested?disk():destination()
  }
  window.entries=async dir=>{
   const names=[]
   for await(const name of dir.keys())names.push(name)
   return names.sort()
  }
  window.read=async(root,path)=>{
   const parts=path.split('/'),name=parts.pop()
   for(const part of parts)root=await root.getDirectoryHandle(part)
   const file=await (await root.getFileHandle(name)).getFile()
   return Array.from(new Uint8Array(await file.arrayBuffer()))
  }
  window.put=async(path,encoded)=>{
   const parts=path.split('/'),name=parts.pop()
   let dir=await disk()
   for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true})
   const h=await dir.getFileHandle(name,{create:true}),s=await h.createWritable()
   await s.write(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
   await s.close()
  }
  const write=FileSystemFileHandle.prototype.createWritable
  FileSystemFileHandle.prototype.createWritable=async function(opts){
   if(window.fullDisk&&this.name==='PICT0001.jpg')throw Error('Backup destination full')
   return write.call(this,opts)
  }
 },platform)
 const put=(name,data)=>p.evaluate(([n,b])=>put(n,b),[name,Buffer.from(data).toString('base64')])
 const file=async name=>Buffer.from(await p.evaluate(async name=>read(await disk(),name),name))
 const names=()=>p.evaluate(async()=>entries(await disk()))
 const archives=()=>p.evaluate(async()=>entries(await destination()))
 return {put,file,names,archives}
}
