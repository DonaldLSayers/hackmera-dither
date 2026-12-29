import {starters,exercised} from './fixtures.mjs'
import {readFileSync as read, writeFileSync as write, mkdirSync} from 'node:fs'
import {pack} from '../web/kit.js'
import {defaultSettings} from '../web/model.js'
import {join} from 'node:path'
const [target,image,dest]=process.argv.slice(2)
const manifest=JSON.parse(read('web/public/kit/manifest.json'))
const settings=defaultSettings()
settings.stock.fill(true)
if(process.argv.includes('--exercise')){
 settings.defer=true;settings.start=1;settings.flash=2;settings.raw=target==='v008'
 settings.sounds=[true,false,false,false,true];settings.stock[1]=false
}
const out=await pack({target,base:read(image),module:read('web/public/kit/'+target+'.arm'),manifest,settings,films:process.argv.includes('--exercise')?exercised():starters()})
for(const [part,files] of Object.entries(out)){
 mkdirSync(join(dest,part),{recursive:true})
 for(const [name,bytes] of Object.entries(files))write(join(dest,part,name),bytes)
}
