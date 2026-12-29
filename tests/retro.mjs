import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {makeEngine} from '../web/engine.js'
import {starters,defaultLook,defaultSettings,encodeConfig,retroGrain,retroPalettes,lookBytes} from '../web/model.js'
const engine=await makeEngine(read('web/public/kit/film.wasm')),[path]=process.argv.slice(2)
const cases=[]
for(const width of [800,960]){
 engine.raw(read(path+'/raw'),width)
 write(path+'/base'+width,engine.render(undefined,true))
 for(let mode=0;mode<4;mode++)for(let size=1;size<=4;size++){
  const palette=(7*mode+5*size)%retroPalettes(mode).length
  const look={...defaultLook(),grain:retroGrain(mode,palette),size,contrast:size===3?20:0}
  write(path+`/want-${width}-${mode}-${size}`,engine.render(look,true))
  cases.push({width,mode,size,look:[...lookBytes(look)]})
 }
}
// Largest palette
const look={...defaultLook(),grain:retroGrain(2,28)}
write(path+'/want-960-2-0',engine.render(look,true));cases.push({width:960,mode:2,size:0,look:[...lookBytes(look)]})
engine.raw(read(path+'/raw'),800)
starters().forEach((f,i)=>write(path+'/film'+i,engine.render(f.look,true)))
write(path+'/cases.json',JSON.stringify(cases))
write(path+'/HACKMERA.DAT',encodeConfig(starters(),{...defaultSettings(),target:process.argv[3]}))
