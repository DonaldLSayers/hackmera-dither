import {readFileSync as file,writeFileSync as write} from 'node:fs'
import {makeEngine} from '../web/engine.js'
import {starters} from '../web/model.js'
const engine=await makeEngine(file('web/public/kit/film.wasm'))
const [path]=process.argv.slice(2)
for(const width of [800,960]){
 engine.raw(file(path+'/raw'),width)
 write(path+'/base'+width,engine.render(undefined,true))
 write(path+'/film'+width,engine.render(starters()[0].look,true))
}
