"""Card-backed settings, sound switches and the native boot display call path."""
from camera import Camera, LAB, ROOT
import struct, subprocess,tempfile
from pathlib import Path

def checksum(b):
    h=2166136261
    for v in b:h=((h^v)*16777619)&0xffffffff
    return h

def run(target,out):
    base=next((LAB/'repos').glob('charmera-firmware-'+target+'*/*.bin'))
    subprocess.run(['node','tests/generate.mjs',target,base,out,'--exercise'],check=True)
    image=next((out/'install').glob('JH*')).read_bytes()
    card={f.name:f.read_bytes() for f in (out/'files').iterdir()}
    data=bytearray(card['HACKMERA.DAT'])
    data[9]=2
    data[13]=0
    data[16]=1
    struct.pack_into('<I',data,4,checksum(data[8:]))
    card['HACKMERA.DAT']=bytes(data)
    # A previous release may have left an enabled, valid animation on the card.
    legacy=struct.pack('<III',0x31414d48,1,12)+bytes(25600)
    c=Camera(target,image,dict(card,**{'HMINTRO.DAT':legacy}))
    c.run(0x21624)
    assert c.get(0x6514)==0x101
    for off in (6,8,14,4,12):assert c.get(c.fw['SOUND_TABLE']+off,2)==65535
    c.stub(0x144b0,'FRAME_SLOT')
    c.run(0x6378)
    assert [b for k,a,b in c.events if k=='POST']==[0x101]
    assert not any(k in ('AUDIO','FRAME_SLOT') for k,a,b in c.events)
    assert c.handle(0x70e2)==1
    for i in range(10):
        assert c.word('menu')==i
        if i==2:
            assert c.get(c.symbols['state']+26,1)==(target=='v008')
            assert c.handle(0x7003)==1
            assert c.get(c.symbols['state']+26,1)==0
        if i>=5:
            assert c.handle(0x7003)==1
            off=[6,8,14,4,12][i-5]
            assert c.get(c.fw['SOUND_TABLE']+off,2)==off
        c.handle(0x7061)
    assert c.word('menu')==0
    c.handle(0x7001)
    c.run('up')
    assert c.word('active')==2 # disabled Warm
    # Keep one verified settings copy when the last write was interrupted.
    c.card['HMST0.DAT']=c.card['HMST0.DAT'][:-4]
    check=Camera(target,image,c.card);check.run(0x21624)
    assert check.get(check.symbols['state']+26,1)==0
    assert check.word('active')==0
    assert check.get(check.symbols['state']+24,1)==31
    print('PASS',target,'video startup, 5 sound switches, original startup screen, interrupted settings write')
if __name__=='__main__':
    for target in ['v008','v012']:
        with tempfile.TemporaryDirectory(dir=LAB) as d:run(target,Path(d))
