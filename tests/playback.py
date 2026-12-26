"""Run the compiled playback controls and the stock Delete Current routine.
Only virtual files are used. Emulate media I/O and the subsequent directory rescan.
"""
from pathlib import Path
import tempfile, subprocess
from camera import Camera, LAB, u32, UC_ARM_REG_R0, UC_ARM_REG_PC, UC_ARM_REG_LR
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

def check_display(c):
    # Start at the native post of the decoded still/AVI thumbnail. Follow its
    # actual display message through the stock jump table, frame copy and
    # compositing code. Only simulate LCD dimensions, frame pool and panel.
    browser=c.get(0x91a4)
    assert browser+10==c.get(0xb9ac) and browser+1==c.get(0xb984)
    buf,frame,dest,slot=0x300000,0x310000,0x320000,0x240000
    c.stub(0x144b0,'FRAME_SLOT')
    offset=0 if c.target=='v008' else 0x444
    for pc,value in [(0xf0a24,160),(0xf0a60,80),(0xf0a9c,1)]:
        c.mu.mem_write(pc+offset,u32(0xe3a00000+value)+u32(0xe12fff1e))
    c.put(c.get(0xa780),buf)
    c.put(c.get(0x15c04)+24,slot)
    c.put(slot,dest)
    c.put(slot+4,0)
    # Use the actual positions of the battery, card, playback and movie
    # icons from each build. Fill the icons with distinctive test pixels.
    table=c.get(0x147a8)
    flags=c.get(0x147a0)
    def draw(media=1,flag=0,count=1,ready=1,screen=0x104,shade=0):
        c.put(c.get(0x7be4),screen)
        c.mu.mem_write(browser+1,bytes([ready]))
        c.mu.mem_write(browser+4,bytes([flag]))
        c.mu.mem_write(browser+10,bytes([count,0]))
        c.mu.mem_write(c.get(0x9b74)+8,bytes([media]))
        pixels=bytearray(shade.to_bytes(2,'little')*12800)
        for y in range(80):pixels[y*320+48:y*320+272]=b'AB'*112
        c.mu.mem_write(buf,bytes(pixels))
        c.mu.mem_write(frame-4,b'HEAD'+bytes(25600)+b'TAIL')
        # 0x15b70 skips these icons in the live photo and video modes.
        icons=[] if screen in (0x101,0x102,0x10d) else [1,8,0x18]+([0x3a] if media==3 else [])
        c.mu.mem_write(flags,bytes(16))
        for i in icons:
            p=c.get(0x147ac)+12*i
            w,h,x,y=[c.get(p+j,2) for j in (0,2,8,10)]
            c.put(table+4*i,0x340000)
            c.mu.mem_write(0x340000,b'XY'*(w*h))
            pos=flags+4*(i//32)
            c.put(pos,c.get(pos)|(1<<(i%32)))
            for row in range(y,y+h):
                start=320*row+2*x
                pixels[start:start+2*w]=b'XY'*w
        c.events.clear()
        c.run(0xa584,0,0,0,0,0,c.get(0xa780),0,0,0,0,0,c.get(0x94a4),end=0xa5a0)
        [(kind,_,msg)]=c.events
        assert kind=='POST' and msg==0x27000000+buf
        c.events.clear()
        c.put(0x250000,frame)
        c.run(0x16c2c,msg,end=0x153cc)
        assert [c.reg(i) for i in range(4)]==[frame,dest,1,0]
        assert c.mu.mem_read(frame-4,4)==b'HEAD' and c.mu.mem_read(frame+25600,4)==b'TAIL'
        after=c.mu.mem_read(frame,25600)
        assert all(after[y*320+48:y*320+320]==pixels[y*320+48:y*320+320] for y in range(80)), 'picture or right icons changed'
        assert after[:320*32]==pixels[:320*32], 'top icons changed'
        return after if after!=pixels else None
    baseline=None
    for media in [1,3]:
        for shade in [0,0x0841,0xffff]:
            out=draw(media,shade=shade)
            assert out is not None, 'no hint reached the playback LCD'
            hint=[int.from_bytes(out[320*y+x*2:320*y+x*2+2],'little') for y in range(40,76) for x in range(24)]
            assert hint.count(0xf609)>30 and hint.count(0xffff)>40
            if baseline is None:baseline=hint
            assert hint==baseline, 'hint must remain legible on non-black margins'
    assert not draw(media=8)
    assert not draw(flag=4) and not draw(flag=8) and not draw(count=0) and not draw(ready=0)
    assert not draw(screen=0x105) and not draw(screen=0x102)

def exercise(target,base,out):
    subprocess.run(['node','tests/generate.mjs',target,base,out],check=True)
    image=next((out/'install').glob('JH*')).read_bytes()
    c=Playback(target,image,{f.name:f.read_bytes() for f in (out/'files').iterdir()})
    c.run(0x21624)
    assert b'Ready.' in c.card['HACKLOG.TXT']
    c.run(0x220d8,2)
    assert c.key(0x104,48)==[0x7008]
    assert c.key(0x104,4)!=[0x7008]
    check_display(c)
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
