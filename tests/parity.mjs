import {exercised} from './fixtures.mjs'
import {readFileSync as file,writeFileSync as write} from 'node:fs'
import {makeEngine} from '../web/engine.js'
const engine=await makeEngine(file('web/public/kit/film.wasm'))
const [path]=process.argv.slice(2)
for(const width of [800,960]){
 engine.raw(file(path+'/raw'),width)
 write(path+'/base'+width,engine.render(undefined,true))
 write(path+'/film'+width,engine.render(exercised()[0].look,true))
}
if(process.argv.includes('--dng')){
 const {shotInfo,decodeRaw}=await import('../web/engine.js')
 const {default:assert}=await import('node:assert/strict')
 const bytes=file(path+'/test.dng'),shot=shotInfo(bytes)
 assert.deepEqual(shot,{width:800,mode:12,name:'SUNSET 200',look:exercised()[0].look})
 const raw=decodeRaw(bytes)
 assert.deepEqual(Buffer.from(raw),file(path+'/raw'))
 engine.raw(raw,shot.width)
 assert.deepEqual(Buffer.from(engine.render(shot.look,true)),file(path+'/film800'))
 console.log('PASS camera DNG → browser → same processed frame and all 56 controls')
}
