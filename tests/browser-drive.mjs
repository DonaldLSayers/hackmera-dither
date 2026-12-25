// Use a private, throwaway directory in the Chromium test profile. The page
// gets real file handles and writes. No removable media is ever opened.
export async function testDrive(page){
 await page.evaluate(async()=>{
  const root=await navigator.storage.getDirectory()
  await root.getDirectoryHandle('DCIM',{create:true})
  window.showDirectoryPicker=async()=>root
  window.putTestFile=async(path,data)=>{
   const parts=path.split('/'),name=parts.pop()
   let dir=root
   for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true})
   const h=await dir.getFileHandle(name,{create:true})
   const stream=await h.createWritable()
   await stream.write(data)
   await stream.close()
  }
  window.readTestFile=async name=>(await root.getFileHandle(name)).getFile()
 })
 return async(name,b)=>page.evaluate(([path,encoded])=>putTestFile(path,Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))),[name,Buffer.from(b).toString('base64')])
}
