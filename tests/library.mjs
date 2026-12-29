// Start a page with Hackmera's original library: one grain film and every Kodak filter.
// This fork opens with the Game Boy and palette modes instead.
import {film,defaultSettings} from '../web/model.js'
export const originalFilms=()=>[film('Try-X 400',5,{contrast:24,shadows:-6,highlights:-9,saturation:-100,grain:22,size:2,vignette:9,sharp:-12,denoise:21,toe:14,shoulder:22},'tryx400')]
const settings={...defaultSettings(),stock:Array(12).fill(true)}
export const originalLibrary=target=>target.addInitScript(v=>{localStorage.getItem('hackmera.1')||localStorage.setItem('hackmera.1',v)},JSON.stringify({films:originalFilms(),settings,index:0}))
