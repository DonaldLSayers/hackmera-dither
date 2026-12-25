"""Generate just the loader extension and payload hashes. No camera firmware needed."""
import json, tempfile, subprocess, sys, hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'firmware/tools'))
import fwaddrs
kit=ROOT/'web/public/kit'
manifest={}
for key,fw in fwaddrs.BUILDS.items():
    with tempfile.TemporaryDirectory() as work:
        a=fw['addr']
        defs=['--defsym=fw_'+n+'='+hex(a[n.upper()]) for n in ('open','read','close','malloc','free')]
        subprocess.run(['arm-none-eabi-as','-mcpu=arm7tdmi','-o','loader.o',ROOT/'firmware/loader.S'],cwd=work,check=True)
        subprocess.run(['arm-none-eabi-ld','-Ttext='+hex(a['LOADER']),'--no-warn-mismatch','-e','loader',*defs,'-o','loader.elf','loader.o'],cwd=work,check=True)
        subprocess.run(['arm-none-eabi-objcopy','-O','binary','-j','.text','loader.elf','loader.dat'],cwd=work,check=True)
        b=(Path(work)/'loader.dat').read_bytes()
        room=a['LOADER_END']-a['LOADER']
        assert len(b)<=room and b[0x88:0x8c]==bytes.fromhex('0000a0e3')
        manifest[key]={'loader':b.ljust(room,b'\0').hex(),'sha256':hashlib.sha256((kit/(key+'.arm')).read_bytes()).hexdigest()}
(kit/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
# Pin each exact release in the downloadable connector. It never trusts a
# module hash received from the browser during a sync.
import re
connector=kit.parent/'hackmera-connect.py'
source=connector.read_text()
for key,entry in manifest.items():
    source,count=re.subn(rf"'{key}': '[0-9a-f]{{64}}'",f"'{key}': '{entry['sha256']}'",source)
    assert count==1
connector.write_text(source)
