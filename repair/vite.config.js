import {readFileSync} from 'node:fs'

// The check ships as one local script. It needs no fetches or preload helper.
export default {
  build:{modulePreload:false},
  plugins:[{
    name:'include-notices',
    generateBundle(){
      this.emitFile({type:'asset',fileName:'NOTICE.txt',source:readFileSync(new URL('../web/public/NOTICE.txt',import.meta.url))})
    }
  }]
}
