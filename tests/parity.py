"""One input through the real compiled ARM and WASM pipelines. Check the DNG strip too."""
import sys, tempfile, json, struct, hashlib, subprocess
from pathlib import Path
from unicorn import UC_HOOK_BLOCK
from camera import Camera, ROOT, LAB, exercise
from chart import synthetic

def run(work):
    samples, raw = synthetic()
    ref=next((LAB/'repos').glob('charmera-firmware-v008*/*.bin'))
    subprocess.run(['node','tests/generate.mjs','v008',ref,work,'--exercise'],check=True)
    (work/'raw').write_bytes(raw)
    subprocess.run(['node','tests/parity.mjs',work],check=True)
    card={f.name:f.read_bytes() for f in (work/'files').iterdir()}
    c=Camera('v008',next((work/'install').glob('JH*')).read_bytes(),card)
    m=c.mu
    c.run(0x21624)
    inp,gp,tmp=0x200000,0x500000,0x650000
    m.mem_write(inp,raw)
    expected=hashlib.sha256(raw).hexdigest()
    stats={'input':expected}
    def count(m,pc,size,user):
        nonlocal n
        n+=size//4
    hook=m.hook_add(UC_HOOK_BLOCK,count)
    for w in ([] if '--quick' in sys.argv else [800,960]):
        length=w*(w*3//4)*3//2
        m.mem_write(gp+length,b'END!')
        n=0
        assert c.run('hm_raw',inp,gp,w,tmp,budget=300000000)==1
        raw_slots=n
        b=bytes(m.mem_read(gp,length))
        assert b==(work/('base'+str(w))).read_bytes()
        n=0
        c.put(0x7d0000,c.symbols['grades'])
        assert c.run('hm_grade',gp,w,w*3//4,c.symbols['config']+32+24,budget=300000000)==1
        result=bytes(m.mem_read(gp,length))
        assert result==(work/('film'+str(w))).read_bytes()
        assert m.mem_read(gp+length,4)==b'END!' and m.mem_read(inp,len(raw))==raw
        stats[w]={'develop_slots':raw_slots,'film_slots':n,'GP420_bytes_equal':length,'sha256':hashlib.sha256(result).hexdigest()}
        print(w,stats[w],flush=True)
    m.hook_del(hook)
    # Model an already complete capture. Both 64 KiB guards must survive verification.
    block=inp-65536
    for start in [0,65536+1600*728]:
        m.mem_write(block+start,b''.join(struct.pack('<I',((i*0x9E3779B1)&0xffffffff)^0x5A5AA5A5) for i in range(start//4,start//4+16384)))
    h=2166136261
    for off in range(0,1600*728,1024):h=((h^c.get(inp+off))*16777619)&0xffffffff
    for name,value in [('pending',1),('raw_block',block),('raw_sample',h),('busy',1),('active',12)]:
        c.put(c.symbols[name],value)
    m.mem_write(c.fw['PHOTO_PATH'],b'C:\\DCIM\\PICT0091.jpg\0')
    for address in [0x32610,0x32898,0xe331c,0xe3344]:c.stub(address,'NOOP')
    c.stub(0xe6988,'NEW'); c.stub(0xe2e30,'RETURN')
    c.run('capture',gp,800,600,budget=500000000)
    assert c.word('developed')==1
    assert bytes(m.mem_read(gp,720000))==(work/'film800').read_bytes()
    c.card['DCIM\\PICT0091.jpg']=bytes(160001)
    c.run('finish',0,0,budget=300000000)
    assert c.events[-1]==('CARD_SYNC',2,1)
    assert len(c.saved['HMETA\\PICT0091.HMR'])==100
    assert b'verify+dng' in c.saved['RAWPAIR.TXT']
    dng=c.saved['RAW\\PICT0091.DNG']
    header=struct.unpack_from('<H',dng,8)[0]
    tags={struct.unpack_from('<H',dng,10+i*12)[0]:struct.unpack_from('<I',dng,18+i*12)[0] for i in range(header)}
    desc=dng[tags[270]:tags[270]+150].decode('ascii')
    assert desc.startswith('Hackmera2/800/12/SUNSET 200') and desc[37:69]==card['HACKMERA.DAT'][56:72].hex()
    assert desc[69:149]==card['HACKMERA.DAT'][8864:8904].hex()
    assert len(dng)==tags[273]+1843200 and dng[tags[273]:]==samples.tobytes()
    (work/'test.dng').write_bytes(dng)
    subprocess.run(['node','tests/parity.mjs',work,'--dng'],check=True)
    assert c.word('pending')==0 and c.word('busy')==0
    stats['dng_unchanged_samples']=len(samples)
    stats['physical_sensor']=False
    print('PASS same packed frame via the compiled ARM capture and DNG writer')
    return stats
if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=LAB) as d:
        result=run(Path(d))
    (ROOT/'build/parity.json').write_text(json.dumps(result,indent=2)+'\n')
