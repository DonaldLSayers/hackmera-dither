"""Run the compiled playback controls and the stock Delete Current routine.
Only virtual files are used. Emulate media I/O and the subsequent directory rescan.
"""
from pathlib import Path
import tempfile, subprocess
from camera import Camera, LAB, UC_ARM_REG_R0, UC_ARM_REG_PC, UC_ARM_REG_LR
from dng_header import build

class Playback(Camera):
    fail=None
    locked=False
    def trap(self,m,pc,length,data):
        kind=self.io[pc]
        if kind not in ('UNLINK','STAT'):return super().trap(m,pc,length,data)
        name=bytes(m.mem_read(self.reg(0),64)).split(b'\0')[0].decode()[3:]
        if kind=='STAT':
            m.mem_write(self.reg(1),bytes([self.locked])+bytes(15))
            value=0
        else:
            assert not self.open
            self.attempts.append(name)
            value=-1 if name==self.fail or name not in self.card else 0
            if value==0:del self.card[name]
        m.reg_write(UC_ARM_REG_R0,value&0xffffffff)
        m.reg_write(UC_ARM_REG_PC,m.reg_read(UC_ARM_REG_LR))

def exercise(target,base,out):
    subprocess.run(['node','tests/generate.mjs',target,base,out],check=True)
    image=next((out/'install').glob('JH*')).read_bytes()
    c=Playback(target,image,{f.name:f.read_bytes() for f in (out/'files').iterdir()})
    c.run(0x21624)
    assert b'Ready.' in c.card['HACKLOG.TXT']
    c.run(0x220d8,2)
    assert c.key(0x104,48)==[0x7008]
    assert c.key(0x104,4)!=[0x7008]
    browser=c.get(0x91a4)
    assert browser+10==c.get(0xb9ac) and browser+1==c.get(0xb984)
    screen=0x300000
    def draw(flag,count,ready=1,used=False):
        frame=bytearray(25600)
        for y in range(80):
            frame[y*320+48:y*320+272]=b'AB'*112
            if y<20 or y>64 or used:frame[y*320+272:y*320+320]=b'XY'*24
        c.mu.mem_write(screen,bytes(frame))
        c.mu.mem_write(browser+1,bytes([ready]))
        c.mu.mem_write(browser+4,bytes([flag]))
        c.mu.mem_write(browser+10,bytes([count,0]))
        c.run('hm_hud',screen)
        after=c.mu.mem_read(screen,25600)
        assert all(not a or a==b for a,b in zip(frame,after))
        return {i//2%160 for i,(a,b) in enumerate(zip(frame,after)) if a!=b}
    assert draw(0,1) and min(draw(0,1))>=136 and max(draw(0,1,used=True))<24
    assert not draw(4,1) and not draw(8,1) and not draw(0,0) and not draw(0,1,0)
    assert c.fw['PHOTO_PATH']==c.get(0x2ba8)
    c.stub(c.fw['UNLINK'],'UNLINK')
    c.stub(0xe2ff0 if target=='v008' else 0xe3418,'STAT')
    for addr in [0x2634,0x2410,0x2224,0x21ac]:c.stub(addr,'RESCAN')
    jpg=r'DCIM\PICT0123.jpg'
    avi=r'DCIM\MOVI0123.avi'
    meta=r'HMETA\PICT0123.HMR'
    raw=r'RAW\PICT0123.DNG'
    def select(file):c.mu.mem_write(c.fw['PHOTO_PATH'],('C:\\'+file+'\0').encode())
    def remove(file,confirmed=True):
        c.attempts=[]
        select(file)
        if confirmed:c.run(0x5e30,end=0x5e34)
        else:c.run(0xa350,end=0xa354)
        assert not c.open
        if not c.locked:assert c.saved==c.card
    def record(enabled=True,mode=0):
        c.card.pop(raw,None)
        select(jpg)
        c.card[jpg]=b'photo'
        c.mu.mem_write(c.symbols['state']+23,bytes([enabled]))
        c.run('record_select',mode,800)
        c.run('record_finish',0)
        return c.card[meta]
    def dng(rec):
        data,off=build()
        prefix=bytearray(data)
        if rec[16]>=12:
            pos=off[270]
            prefix[pos+14:pos+16]=b'12'
            prefix[pos+17:pos+36]=rec[20:39].rstrip(b'\0').ljust(19,b' ')
            prefix[pos+37:pos+149]=rec[40:96].hex().encode()
        return bytes(prefix)+bytes(1280*720*2)
    paired=record()
    negative=dng(paired)
    c.card[raw]=negative
    c.card[avi]=b'video'
    intact=dict(c.card)
    remove(jpg,False)
    assert c.attempts==[jpg] and c.card[raw]==negative and c.card[meta]==paired
    c.card[jpg]=intact[jpg]
    c.locked=True
    remove(jpg)
    assert not c.attempts and c.card==intact
    c.locked=False
    c.fail=jpg
    remove(jpg)
    assert c.attempts==[jpg] and c.card==intact
    c.fail=None
    remove(avi)
    assert c.attempts==[avi] and c.card=={k:v for k,v in intact.items() if k!=avi}
    for path in [r'SPIDCIM\SPI01.jpg',jpg+'.bak',jpg.replace('0123','0A23')]:
        c.card[path]=b'photo'
        remove(path)
        assert c.attempts==[path] and c.card[raw]==negative
    remove(jpg)
    assert c.attempts==([jpg,raw,meta] if target=='v008' else [jpg,meta])
    assert (raw in c.card)==(target!='v008') and jpg not in c.card and meta not in c.card
    record()
    remove(jpg)
    assert c.attempts==[jpg,meta] and jpg not in c.card
    record(False)
    c.card[raw]=negative
    remove(jpg)
    assert c.attempts==[jpg,meta] and c.card[raw]==negative
    for bad in [negative[:-1],bytes(len(negative)),negative[:414]+b'02'+negative[416:]]:
        record()
        c.card[raw]=bad
        remove(jpg)
        assert c.attempts==[jpg,meta] and c.card[raw]==bad
    for change in ['missing','damaged','reused']:
        record()
        c.card[raw]=negative
        if change=='missing':del c.card[meta]
        elif change=='damaged':c.card[meta]=paired[:-1]+b'X'
        else:c.card[jpg]+=b'new'
        remove(jpg)
        assert c.attempts==[jpg] and c.card[raw]==negative
    if target=='v008':
        rec=record(True,12)
        c.card[raw]=dng(rec)
        remove(jpg)
        assert c.attempts==[jpg,raw,meta]
        record()
        c.card[raw]=negative
        c.run('record_select',0,800)
        c.run('record_finish',0)
        assert c.card[meta][18]==0
        remove(jpg)
        assert c.card[raw]==negative and c.attempts==[jpg,meta]
    print('PASS',target,'Play, playback hint, locked files, video, JPEG, pair, missing RAW and mismatched records')

if __name__=='__main__':
    for t in ['v008','v012']:
        with tempfile.TemporaryDirectory(dir=LAB) as d:
            exercise(t,next((LAB/'repos').glob('charmera-firmware-'+t+'*/*.bin')),Path(d))
