import {unzipSync} from 'fflate'
import {builds, hash, installerName, restoreNames} from '../web/kit.js'
import manifest from '../web/public/kit/manifest.json' with {type:'json'}

// Fingerprints of the first 624 or 1424 bytes of the camera's JPEGs. Derived
// from stock header templates at card Q75/80/85 and internal Q45. A format
// may be shared between sensors, even when many pre-install photos agree.
const profiles = new Map([
  ['6b94583ec30ea92aa1e539d0425b4af39a3dba0bcdfcb86b935b319879ee0320','960×720 Q45'],
  ['7610a609da3323887ea6eb9eb86a302ace990ecbf93e8759411bbfa2eb7bf58b','1440×1080 Q75'],
  ['f69f612f151058f9e025d3a3c8456fd96cc60389dfe73182e9a489e424743b5f','1440×1080 Q80'],
  ['edd8fde89be91ff783f11f6128f0236d8b1a250bb6b5b30165025165a760afd6','1440×1080 Q85'],
  ['70ee962b2f2b835446395c07e2f622e32b6b6ea8771ce80c5916c3851bc02ece','960×720 Q45'],
  ['f4d5fd6aa4a7748f41f32676e0f940b728a14e9beaf838574058373ed712366c','1440×1080 Q75'],
  ['74e45dbc8ad30761dc0d7eeaf72a8ecf544df0eb9cf1c36f629f5d60228ca518','1440×1080 Q80'],
  ['fbe0b2ec07f3c87be43314d5fb112cbf8fbc0b4aa178bae51a6ee4708fdedaa3','1440×1080 Q85']
])
// Reviewed images in daemond-dev/charmera-toolkit, recipes.json at de8b1f3.
const toolkit = new Map([
  ['b10a2f1c6302afbad8c205bd2f1e23c0ed244f6f3c553b513f2bd41f4b446906','v006'],
  ['9b8841d7b0674ca047a67b06594b92e67d17c387b6fab11f4b5191abc644c3ec','v006'],
  ['6a7aa6d66914805e741d7da3ae743a5250f0f1ef90622b3acc9da4bb75d2547b','sensor probe'],
  ['02e2729cffa4dd835f2b138b4ff4df9be89baecfb96f473665dc4b3411e7d2d5','sensor probe'],
  ['76ccada72a0f11a1e0cee7d527a0ad557ae5477cf8a2ec405ddccd796a04fe23','v012'],
  ['8e1a419bf9d3996f21d267e6c3bbdc4fb52297cab5bec6c46645e31f74db754e','v012']
])
const problem = text => ({text, caution:true})
const first = async (file,n) => new Uint8Array(await file.slice(0,n).arrayBuffer())

export async function checkPhoto(file) {
  const unknown = problem('No match. Choose an unedited JPEG saved by the camera.')
  if (!/\.jpe?g$/i.test(file.name) || file.size<=624) return unknown
  let data = await first(file,624)
  if (data[0]!==255 || data[1]!==216 || data[2]!==255 || data[3]!==192) return unknown
  if (data[21]===255 && data[22]===254 && data[23]===0 && data[24]===17) {
    if (file.size<=1424) return unknown
    data = await first(file,1424)
    for (const at of [0x36c,0x50a,0x51e]) data.fill(0,at,at+19)
  }
  const profile = profiles.get(await hash(data))
  if (!profile) return unknown
  return {text:(data.length===624?'Short header (624 bytes)':'Long header (1,424 bytes)')+' · '+profile, header:data.length}
}

// The toolkit's A7 sensor scan has one 49-byte record per responding address.
// Do not turn echoes or repeated 8-bit register values into a sensor ID.
// See charmera-toolkit issues #8 and #9.
function sensor(data) {
  const invalid = problem('Unrecognised sensor report. Keep the original file.')
  if (data[0]!==167 || data[1]!==1 || data[2]>112 || data.length!==3+49*data[2]) return invalid
  const responses = []
  for (let i=3;i<data.length;i+=49) {
    const address=data[i], registers=data.subarray(i+1,i+49)
    if (address<8 || address>119) return invalid
    const label='0x'+address.toString(16).padStart(2,'0').toUpperCase()+' · '
    let result='ID inconclusive'
    if (registers.every((v,k)=>v===k%32)) result='address echo, ID inconclusive'
    else if (registers.every(v=>v===registers[0])) result='constant response, ID inconclusive'
    else if (address===0x36 && registers[10]===0x97 && registers[11]===0x32) result='97 32, consistent with OV9732'
    else if (address===0x3c) result='SP140A address, ID unconfirmed'
    responses.push(label+result)
  }
  return {text:'Existing sensor scan · '+(responses.join(' / ')||'no response recorded')}
}

async function binary(name, data) {
  if (!data.length) return problem('Empty software file. The copy may have failed.')
  const digest = await hash(data)
  if (name==='HACK.BIN') {
    for (const [target, info] of Object.entries(manifest)) {
      const version=info.sha256===digest?info.version:info.previous[digest]
      if (version) return {text:'Card module · Hackmera '+version+' · '+target, target, type:'module'}
    }
    return problem('Unknown HACK.BIN card module.')
  }
  if (toolkit.has(digest)) return {text:'Charmera Toolkit · '+toolkit.get(digest)}
  if (!name.startsWith('JH_')) {
    if (digest===builds.v008) return {text:'Kodak v008 source file · also used for restores'}
    if (digest==='63e396846f949600c2c1881920860821f2fcd70a70ac79ca54eebaee4a0ccb1c') return {text:'Kodak v012 source file'}
    return problem('No matching software file. Choose the Hackmera ZIP or its JH_ file.')
  }
  if (data.length!==0x169000) return problem('Unexpected update size. This may be an incomplete copy or a different build.')
  const normalized = name.replace(/\.BIN$/,'.bin')
  for (const target of ['v008','v012']) {
    if (digest===builds[target]) {
      const text='Kodak restore · '+target
      if (normalized!==restoreNames[target]) return problem(text+' · filename differs from the original')
      return {text, target, type:'restore'}
    }
    if (await installerName(target,normalized,data)) return {text:'Hackmera installer · '+target,target,type:'install'}
  }
  if (Object.values(restoreNames).includes(normalized)) return problem('Contents differ from the expected Kodak restore file.')
  if (/^JH_5408\d{12}_[\dA-F]{8}\.BIN$/.test(name) && data.reduce((s,n)=>s+n,0)!==parseInt(name.slice(-12,-4),16))
    return problem('Update contents disagree with the filename. The copy may be incomplete.')
  return problem('Unrecognised update. Its version could not be verified.')
}

async function checkZip(file) {
  const invalid=problem('Couldn’t read this package. Extract it on your computer and choose the JH_ file and HACK.BIN instead.')
  // Hackmera uses stored entries. Ignore unrelated files and never inflate
  // a compressed entry or extract files to the user's filesystem.
  let count=0, size=0
  let entries
  try {
    entries=unzipSync(await first(file,file.size),{filter:entry=>{
      if (!/^(JH_[A-Z0-9_]+\.BIN|HACK\.BIN|HACKMERA\.DAT)$/i.test(entry.name)) return false
      size+=entry.size
      if (++count>3 || entry.compression!==0 || entry.size!==entry.originalSize || size>2097152) throw Error()
      return true
    }})
  } catch { return invalid }
  const names=Object.keys(entries)
  const updates=names.filter(name=>/^JH_/i.test(name))
  const modules=names.filter(name=>/^HACK\.BIN$/i.test(name))
  if (updates.length!==1 || modules.length!==1 || names.length!==count) return invalid
  const update=await binary(updates[0].toUpperCase(),entries[updates[0]])
  const module=await binary('HACK.BIN',entries[modules[0]])
  const text=update.text+' / '+module.text
  if (update.target && module.target && update.target!==module.target) return problem(text+' · versions disagree')
  if (update.type==='install' && !names.some(n=>/^HACKMERA\.DAT$/i.test(n))) return problem(text+' · settings file missing')
  return {text,caution:update.caution||module.caution}
}

export async function checkSoftware(file) {
  const name=file.name.toUpperCase()
  if (name==='HACKLOG.TXT') {
    const t=new TextDecoder().decode(await first(file,4096))
    const record=/^(?:restore: [^\r\n]+\r?\n)?Hackmera [\w.-]+ (v008|v012) at /.exec(t)
    const result=record?'Earlier Hackmera startup · '+record[1]:'Unrecognised startup log'
    if (/^restore: .*?(?:ignored|cannot open)/.test(t)) return problem(result+' · restore rejected or unreadable')
    return record?{text:result}:problem(result)
  }
  if (name==='SENSOR.TXT' && file.size<=5500) return sensor(await first(file,file.size))
  if (name.endsWith('.ZIP')) {
    if (file.size>4194304) return problem('ZIP too large. Choose the installer or restore ZIP, not the photo backup.')
    return checkZip(file)
  }
  if (name.endsWith('.BIN') && file.size<=2097152) return binary(name,await first(file,file.size))
  return problem('Skipped. Choose an installer, restore package or camera log.')
}
