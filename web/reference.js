import {hash,builds,classify} from './kit.js'

// Only the selected, immutable public file can be requested. Check the full
// download, including the blanked settings area of the larger v012 image.
// Classify its program separately, just as we do for a local file.
export const references={
 early:{
  target:'v008',sensor:'SP140A',repo:'charmera-firmware-v008_test',
  revision:'57f517e959d6147ec636202bce99e03175fa8ef9',file:'charmera-v008_test-2025-11-19.bin',
  size:1478656,digest:builds.v008
 },
 late:{
  target:'v012',sensor:'OV9732',repo:'charmera-firmware-v012',
  revision:'39150fbc584e4cb7c5bf091f56b9888f07379578',file:'charmera-v012-2026-01-12-clean.bin',
  size:2097152,digest:'63e396846f949600c2c1881920860821f2fcd70a70ac79ca54eebaee4a0ccb1c'
 }
}
export function source(ref){
 return 'https://github.com/the-dumping-grounds/'+ref.repo+'/blob/'+ref.revision+'/'+ref.file
}
export async function fetchReference(ref,signal){
 if(!Object.values(references).includes(ref))throw Error('Identify the camera first.')
 const url='https://raw.githubusercontent.com/the-dumping-grounds/'+ref.repo+'/'+ref.revision+'/'+ref.file
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})
 if(!response.ok)throw Error('GitHub could not provide the file.')
 const data=new Uint8Array(await response.arrayBuffer())
 if(data.length!==ref.size||await hash(data)!==ref.digest||await classify(data)!==ref.target)
  throw Error('The downloaded file did not match the verified '+ref.target+' copy. It was discarded.')
 return data
}
