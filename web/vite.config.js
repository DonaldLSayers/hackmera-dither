import {readFileSync} from 'node:fs'

// GitHub Pages can't send headers, so the build carries the same policy in the
// page. Browsers ignore frame-ancestors there.
const {headers}=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url)))
const policy=headers[0].headers.find(h=>h.key==='Content-Security-Policy').value.replace(/frame-ancestors [^;]+;\s*/,'')
export default {
 // Relative paths work at the top of a domain and in a project folder.
 base:'./',
 plugins:[{
  name:'page-policy',apply:'build',
  transformIndexHtml:()=>[
   {tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:policy},injectTo:'head-prepend'},
   {tag:'meta',attrs:{name:'referrer',content:'no-referrer'},injectTo:'head-prepend'}
  ]
 }]
}
