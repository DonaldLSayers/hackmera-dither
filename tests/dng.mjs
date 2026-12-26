import {starters} from './fixtures.mjs'
import {readFileSync as file} from 'node:fs'
import {lookBytes,extraBytes} from '../web/model.js'
export function syntheticDNG(width=960){
 const header=file('firmware/mods/dng_header.h','utf8').split('{')[1].match(/[0-9]+/g).map(Number)
 const data=Buffer.alloc(header.length+1843200)
 data.set(header)
 const at=data.indexOf('Hackmera2/')
 const f=starters()[1]
 const meta='Hackmera2/'+width+'/13/'+f.name.toUpperCase().padEnd(19,' ')+'/'+Buffer.from([...lookBytes(f.look),...extraBytes(f.look)]).toString('hex')
 data.write(meta,at,'ascii')
 for(let i=0;i<921600;i++)data.writeUint16LE(i%1024,header.length+2*i)
 return data
}
