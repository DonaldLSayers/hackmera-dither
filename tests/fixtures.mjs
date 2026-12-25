import {film} from '../web/model.js'
export const starters=()=>[
 film('Sunset 200',0,{warmth:7,contrast:15,fade:9,saturation:8,amber:9,grain:12,size:1},'sunset'),
 film('Pine 400',1,{tint:-6,contrast:12,shadows:8,highlights:-15,cool:11,saturation:-14,grain:16,size:2},'pine'),
 film('Silver 800',2,{contrast:30,fade:7,saturation:-100,grain:20,size:2,vignette:17},'silver'),
 film('After Dark',3,{contrast:23,brightness:-9,tint:5,cool:27,amber:18,fade:4,grain:9,vignette:12},'night')
]

export function exercised(){
 const list=starters()
 Object.assign(list[0].look,{exposure:1,mid:-10,black:-4,white:6,toe:14,shoulder:-5,sharp:9,texture:11,denoise:3,clarity:13,vibrance:15,redHue:13,greenSat:-17,blueLum:22,shadowHue:19,shadowTone:6,lightHue:4,lightTone:8,balance:-20})
 return list
}
