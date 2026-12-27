// Templates contain fixed labels only. Free text is read from the controls
// when the report is built, never used to generate HTML.
const unsure='Not sure'
const versions=['v008 · SP140A','v012 · OV9732','v006','Other']
const transfer=['Direct copy from the website','ZIP copied over USB-C','ZIP copied with a card reader','Other']
const progress=['Upgrade reached 100%','Program error','Upgrade stopped below 100%','Upgrade started, end unknown','No Upgrade screen appeared','Couldn’t copy the files','Other']
const edition=['Original / 1987','Millennium','CLOT','Other']
const extra=id=>`<label class="extra" hidden>Please specify
  <input id="${id}-other" type="text" autocomplete="off" spellcheck="false" maxlength="220" placeholder="Add a short detail"></label>`

function pick(id,title,options,short=title,placeholder=unsure){
  return `<div class="question" data-label="${short}">
    <label for="${id}">${title}</label>
    <div class="select"><select id="${id}"><option value="">${placeholder}</option>${options.map(x=>'<option>'+x+'</option>').join('')}</select><i data-icon="ChevronDown"></i></div>
    ${options.includes('Other')?extra(id):''}
  </div>`
}
function chips(name,legend,options,short){
  return `<fieldset class="question" data-label="${short}"><legend>${legend}</legend><div class="chips">
    ${options.map(x=>`<label><input type="radio" name="${name}" value="${x}"><span>${x}</span></label>`).join('')}
    </div>${options.includes('Other')?extra(name):''}</fieldset>`
}
function preview(){
  const examples=[['menu','Stays on menu'],['blank','Black preview'],['noise','Lines or static'],['view','Live view works']]
  return `<fieldset class="question" data-label="Photo"><legend>What happens when you choose Photo?</legend>
  <div class="previews">${examples.map(([mode,text])=>`
    <label><input type="radio" name="photo" value="${text}">
      <span><svg aria-hidden="true" viewBox="0 0 200 94"><use href="#${mode}"/></svg>${text}<i data-icon="Check"></i></span>
    </label>`).join('')}</div>
  <div class="chips">${['Can’t reach Photo','Not sure','Other'].map(v=>`<label><input type="radio" name="photo" value="${v}"><span>${v}</span></label>`).join('')}</div>
  ${extra('photo')}</fieldset>`
}

const intro=(title,text)=>`<h1 tabindex="-1">${title}</h1><p class="lead">${text}</p>`
const visual=`<div class="example">
  <svg aria-hidden="true" viewBox="0 0 200 94"><use href="#updating"/></svg>
  <div><strong>Think of the camera screen</strong><p>Did “Upgrade” reach 100% on the camera? A completed file transfer on the computer only confirms the copy.</p></div>
</div>`
function upgrade(id){
  return `<div>${pick(id+'-progress','Did the camera reach 100%?',progress,'Upgrade')}
    <div class="percentage" hidden>${pick(id+'-stop','Where did it stop?',['0%','1–24%','25–49%','50–74%','75–99%'],'Stopped at')}</div>
  </div>`
}

export function attempt(id){
  return `<article class="attempt">
    <div class="row"><h2 tabindex="-1"></h2><button class="remove-attempt"><i data-icon="X"></i> Remove</button></div>
    <div class="grid">
      ${pick(id+'-version','Which version did you try?',versions,'Version')}
      ${pick(id+'-transfer','How did you copy it?',transfer,'Transfer')}
      ${upgrade(id)}
      ${pick(id+'-after','What happened afterwards?',[
        'Photo and Video worked','Still frozen in Photo or Video','Same issue as before','The problem changed','Camera wouldn’t start','Didn’t restart it','Other'
      ],'Afterwards')}
    </div>
  </article>`
}

export const sections=[
  {name:'Symptoms', html:`
    ${intro('What’s happening now?','Create a report to share with Hackmera. Answer from memory and skip anything you’re unsure about.')}
    ${preview()}
    <div class="grid">
      ${pick('video','What about Video?',['Works normally','Stays on the menu','Black preview','Lines or static','Won’t record','Can’t reach Video','Other'],'Video','Haven’t checked')}
      ${pick('menu-state','Menus and saved photos',['Both work','Menus work, playback fails','Static over menus or logo','Menus freeze','Camera won’t turn on','Other'],'Menus and playback')}
      ${pick('cardless','Photo without the microSD card',['Live view works','Same issue as with the card','Can’t reach the menu','Other'],'Photo without card','Haven’t checked')}
      ${pick('sound','Do buttons still make sounds?',['Yes','No','Sound was turned off','Other'],'Button sounds')}
    </div>
    <details class="more"><summary>More clues, if you remember them</summary>
      <div class="grid">
        ${pick('settings','What’s in Date &amp; Time now?',['Extra Hackmera settings','Only Kodak settings','Can’t open settings','Other'],'Date and Time menu')}
        ${pick('drive','USB connection with card inside',['Drive appears','No drive appears','Other'],'USB with card','Haven’t checked')}
        ${pick('backup','Backup of the original software',['Saved directly from the chip','Only a download or photo backup','None','Other'],'Original software backup')}
        ${pick('previous','Earlier software changes',['None before Hackmera','Another custom version','Other'],'Earlier modifications')}
      </div>
    </details>`},
  {name:'Installation', html:`
    ${intro('Installing Hackmera','Tell us what happened the first time you tried Hackmera. It’s fine to choose “Not sure” for the version.')}
    <div class="grid">
      ${pick('edition','Edition on the box',edition,'Edition')}
      ${pick('before','Before installing Hackmera',['Photo and Video both worked','Already had trouble','Hadn’t tried the camera','Other'],'Before installing')}
      ${pick('identify','How was the version chosen?',['The app matched an original photo','Manual choice after no match','I picked a version manually','I used a different tool','Other'],'Identification')}
      ${pick('install-version','Which version did you choose?',versions,'Version')}
      ${pick('device','Which device did you use?',['Windows PC','Mac','Linux PC','Chromebook','Android','iPhone or iPad','Other'],'Device')}
      ${pick('install-transfer','How did you copy Hackmera?',transfer,'Transfer')}
    </div>
    ${visual}
    <div class="grid">
      ${upgrade('install')}
      ${pick('when','When did the problem start?',['Before installation','On the first restart','After using Hackmera for a while','After an update','After a Kodak restore','Other'],'Problem started')}
    </div>`},
  {name:'Restore attempts', html:`
    ${intro('Restoring Kodak software','The camera can skip an update even when the file copied successfully. Tell us what appeared on the camera each time.')}
    ${chips('restored','Did you try to restore Kodak software?',['Yes','No','Not sure'],'Tried restoring')}
    <div id="restores" hidden>
      ${visual}
      <p class="order">Start with the <strong>first</strong> restore. Include attempts where nothing appeared on the camera.</p>
      <div id="attempts"></div>
      <button id="add" class="secondary"><i data-icon="Plus"></i>Add another restore attempt</button>
    </div>`},
  {name:'File checks', optional:true, html:`
    ${intro('Check saved files','These checks are optional. Use files you already have on your computer or phone. There’s no need to download anything again.')}
    <p class="private"><i data-icon="LockKeyhole"></i>All checks run on this device. Your photos and files are never uploaded.</p>
    <article class="check">
      <h2><i data-icon="Images"></i>Photos from before installation</h2>
      <p>We check a small section at the start of each JPEG to see which software may have saved it. We don’t display the picture. Photos alone can’t confirm the camera’s sensor.</p>
      <p>Choose one or two <strong>unedited JPEGs</strong> taken on this Charmera <strong>before any software changes</strong>. If you saved a photo backup, extract it first. Avoid screenshots and images from chat apps.</p>
      <div id="photos"></div>
    </article>
    <article class="check">
      <h2><i data-icon="Package"></i>Installer and restore files</h2>
      <p>Choose <strong>both kinds of ZIP</strong> if you have them. We check which versions they contain and look for incomplete copies. These files can’t prove what’s running on the camera.</p>
      <div class="sample"><i data-icon="FileArchive"></i><div><strong>Hackmera installation</strong><p>The ZIP you used to install Hackmera.</p><code>Hackmera-v008-installer.zip</code></div></div>
      <div class="sample"><i data-icon="FileArchive"></i><div><strong>Kodak restore</strong><p>Each ZIP you used to go back to Kodak software.</p><code>Hackmera-v012-restore-usb.zip</code></div></div>
      <p>Either ZIP can say <strong>v008</strong> or <strong>v012</strong>. Look in Downloads. If you used direct transfer or extracted the ZIP, you can choose saved copies of <code>JH_…bin</code> and <code>HACK.BIN</code> instead.</p>
      <details><summary>Have a camera log or a sensor report?</summary>
        <p><code>HACKLOG.TXT</code> can tell us which version started earlier or if a restore was rejected. <code>SENSOR.TXT</code> can give clues about the sensor. Only include these if you already have them. Don’t install a tool to create them.</p>
      </details>
      <div id="software"></div>
    </article>`},
  {name:'Your report', html:`
    ${intro('Review your report','Copy the text and paste it into your conversation with the person helping you. Nothing is sent automatically.')}
    <p class="private"><i data-icon="LockKeyhole"></i>Only the text below is shared when you send it. Check any details you typed before sharing.</p>
    <div id="empty" hidden><p>There are no answers or file checks yet.</p><button class="secondary" id="start">Go to symptoms</button></div>
    <div id="summary">
      <div class="row report-actions">
        <button class="primary" id="copy"><i data-icon="Copy"></i>Copy report</button>
        <button class="secondary" id="save"><i data-icon="Download"></i>Save as text</button>
      </div>
      <p id="result" role="status"></p>
      <pre tabindex="0" id="report" aria-label="Report to share"></pre>
      <p class="hint">To change an answer, go back to that step. Your other answers will stay here.</p>
    </div>`}
]

export function readAnswers(root){
  const answers=[]
  for(const field of root.querySelectorAll('.question')){
    // Inactive steps are hidden too. Skip only conditional questions.
    if(field.closest('.percentage[hidden], #restores[hidden]')) continue
    const input=field.querySelector('select, input:checked')
    if(!input?.value) continue
    let value=input.value
    if(value==='Other'){
      const detail=field.querySelector('.extra input').value.trim()
      if(detail) value+=' — '+detail
    }
    answers.push(field.dataset.label+' — '+value)
  }
  return answers
}
