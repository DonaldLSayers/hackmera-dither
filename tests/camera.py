"""Integration test: browser-generated files, public firmware, real compiled extension.
No camera access. Storage, sensor transfers, hardware and display I/O are virtual.
"""
from pathlib import Path
import struct,sys,subprocess,tempfile,hashlib
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_ARM, UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_R0,UC_ARM_REG_SP,UC_ARM_REG_LR,UC_ARM_REG_PC
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'firmware/tools'))
import fwaddrs
LAB=ROOT/'.research'
BASE=0x400000
STOP=0x7f0000
def u32(v):return struct.pack('<I',v)
def check(test,label):
    if not test:raise AssertionError(label)
def check_scrollbar(frame,at):
    """Verify the whole margin including arrow direction and both endpoints."""
    for y in range(80):
        pixels=struct.unpack_from('<6H',frame,320*y+308)
        expected=[0]*6
        if 8<=y<72:expected[2:4]=[0x528a]*2
        if 8+3*at<=y<24+3*at:expected[1:5]=[0xffff]*4
        if (at>0 and 2<=y<=4) or (at<16 and 75<=y<=77):
            i=min(y,79-y)-2
            expected[2-i:4+i]=[0xf609]*(2+2*i)
        assert list(pixels)==expected,(at,y,pixels)
class Camera:
    def __init__(self,target,stock,card,symbol_file=None):
        self.target=target;self.dc=0;self.ticks=100
        self.fw=f=fwaddrs.BUILDS[target]['addr']
        self.symbols={name:BASE+int(k,16) for k,_,name in (row.split() for row in (symbol_file or ROOT/f'build/{target}.map').read_text().splitlines())}
        self.mu=m=Uc(UC_ARCH_ARM,UC_MODE_ARM)
        m.mem_map(0,0x800000)
        m.mem_write(0,stock[512:0x120000])
        self.card=card
        self.saved=card.copy()
        self.open={}
        self.events=[]
        self.io={}
        self.reg=lambda i:m.reg_read(UC_ARM_REG_R0+i)
        self.get=lambda a,n=4:int.from_bytes(m.mem_read(a,n),'little')
        self.put=lambda a,k:m.mem_write(a,u32(k))
        self.word=lambda name:self.get(self.symbols[name])
        for k in ('OPEN','READ','WRITE','CLOSE','MALLOC','FREE','SPRINTF','DELAY','TICKS','FINDFIRST','FSTAT','LED','PREVIEW_DRAW','SETTER','STOCK_OVERLAY','PHOTO_FINISH','PHOTO_SHUTTER','MKDIR','CARD_SYNC'):
            self.stub(f[k],k)
        for a,k in [(0x25990,'SEND'),(0x60690 if target=='v008' else 0x60a10,'BLOCKED'),(0x1e850,'AUDIO'),(0x8f308 if target=='v008' else 0x8f730,'POST')]:
            self.stub(a,k)
        for off in (4,6,8,12,14):m.mem_write(f['SOUND_TABLE']+off,bytes([off,0]))
        self.stub(0x14444,'STOCK_ICONS')
        self.alloc=BASE
    def stub(self,a,k):
        self.io[a]=k
        self.mu.hook_add(UC_HOOK_CODE,self.trap,begin=a,end=a)
    def trap(self,m,pc,length,data):
        kind=self.io[pc]
        a,b,c,d=[self.reg(i) for i in range(4)]
        value=0
        def string(addr):return bytes(m.mem_read(addr,100)).split(b'\0')[0].decode('ascii')
        if kind=='NATIVE_OK':self.last_stock_id=self.get(a+14,2)
        if kind=='MALLOC':
            value=self.alloc
            self.alloc+=(a+31)&~31
            assert self.alloc<0x700000
        elif kind=='FINDFIRST':
            found=[p for p in self.card if p.startswith('JH_5408202505201029')]
            if found:m.mem_write(b+18,found[0].encode()+b'\0');value=81
            else:value=-1
        elif kind=='CARD_SYNC':
            assert a==2 and not self.open
            self.saved=self.card.copy()
            self.events.append((kind,a,self.word('busy')))
        elif kind=='FSTAT':
            self.put(b+4,len(self.card[self.open[a][0]]))
        elif kind=='NEW':
            name=string(a)[3:]
            if name in self.card:value=-1
            else:
                value=77
                self.card[name]=b''
                self.open[value]=[name,0]
        elif kind=='RETURN':value=a
        elif kind=='OPEN':
            name=string(a)[3:]
            if b==0x602:self.card[name]=b''
            if name in self.card:
                value=next(i for i in range(1,80) if i not in self.open)
                self.open[value]=[name,0]
            else:value=-1
        elif kind=='CLOSE':self.open.pop(a,None)
        elif kind in ('READ','WRITE'):
            name,p=self.open[a]
            if kind=='READ':
                chunk=self.card[name][p:p+c];value=len(chunk)
                if value:m.mem_write(b,chunk)
            else:
                self.card[name]+=bytes(m.mem_read(b,c));value=c
            self.open[a][1]+=value
        elif kind=='SPRINTF':
            fmt=string(b)
            if 'RAW+JPEG' in fmt:text='Raw log'
            elif fmt.startswith('Volume '):text=fmt%(c,d)
            elif 'DNG' in fmt or fmt.startswith('Applied config '):text=fmt%c
            elif '%s' in fmt and 'Hackmera' in fmt:text=fmt%(string(c),string(d),BASE)
            elif '%s' in fmt:text=fmt.replace('%s',string(c),1)
            else:text=fmt
            m.mem_write(a,text.encode()+b'\0');value=len(text)
        elif kind=='TICKS':value=self.ticks
        elif kind=='DC':value=self.dc
        elif kind=='FRAME_SLOT':value=0x250000+16*sum(k=='POST' for k,a,b in self.events)
        else:self.events.append((kind,a,b))
        m.reg_write(UC_ARM_REG_R0,value&0xffffffff)
        m.reg_write(UC_ARM_REG_PC,m.reg_read(UC_ARM_REG_LR))
    def run(self,fn,*args,end=STOP,budget=15000000):
        m=self.mu
        p=self.symbols[fn] if isinstance(fn,str) else fn
        for i,k in enumerate(args):m.reg_write(UC_ARM_REG_R0+i,k)
        m.reg_write(UC_ARM_REG_SP,0x7d0000)
        m.reg_write(UC_ARM_REG_LR,STOP)
        try:m.emu_start(p,end,count=budget,timeout=45000000 if budget>=200000000 else 10000000)
        except Exception as e: print('PC',hex(m.reg_read(UC_ARM_REG_PC)),fn);raise
        check(m.reg_read(UC_ARM_REG_PC)==end,('timeout',fn,hex(m.reg_read(UC_ARM_REG_PC))))
        return self.reg(0)
    def key(self,screen,ticks,callback=0x78fc):
        self.put(self.get(0x7be4),screen);self.put(0x240000,ticks)
        self.events.clear();self.run(callback,0x240000)
        assert not self.get(0x240000,2)
        return [v for k,_,v in self.events if k=='SEND']
    def handle(self,msg,s=0x102):
        self.put(0x240000,msg)
        return self.run('handle',0x240000,s)
def exercise(target,reference,work,exercise):
    output=work/target
    subprocess.run(['node','tests/generate.mjs',target,reference,output]+(['--exercise'] if exercise else []),check=True)
    file,=(output/'install').glob('JH*')
    stock=file.read_bytes()
    card={f.name:f.read_bytes() for f in (output/'files').iterdir()}
    cam=Camera(target,stock,dict(card)); m=cam.mu
    # Run the native drive geometry routine on a mounted FAT32 volume.
    drive=cam.get(0xe15cc if target=='v008' else 0xe19f4)+2*0x60
    cam.put(cam.get(cam.fw['CARD_GEOMETRY']+0x6c)+2*0x110+0x108,drive)
    m.mem_write(drive,struct.pack('<BBHH',2,0,512,63))
    cam.put(drive+0x34,900000)
    # Mount and UI notification are separate stock tasks. At loader entry
    # the drive is available but the UI can still report "no card".
    cam.run(0x220d8,255)
    check(cam.run(0x3064,0,0,0,0,0,0,cam.get(0x2170),end=0x3074)==0,'loader')
    assert cam.get(cam.get(0x31ac),1)==2 and cam.run(0x21ea0)==255
    cam.run(0x30a4,end=0x30ac)
    cam.run(0x220d8,2)
    check(b'Ready' in cam.card['HACKLOG.TXT'],cam.card['HACKLOG.TXT'])
    applied=struct.unpack_from('<I',card['HACKMERA.DAT'],4)[0]
    assert b'Applied config %08x.'%applied in cam.saved['HACKLOG.TXT']
    assert b'Volume 900000 clusters of 32768 bytes.' in cam.saved['HACKLOG.TXT'],cam.saved['HACKLOG.TXT']
    assert cam.get(cam.symbols['state']+26,1)==(target=='v008')
    assert cam.get(cam.symbols['state']+23,1)==(exercise and target=='v008')
    check(cam.run(0x21624)==0 and cam.alloc==BASE+65536,'once')
    assert cam.get(0x6514)==(0x102 if exercise else 0x10d)
    if exercise:
        cam.run(0x6378)
        assert ('AUDIO',2,cam.get(0x6514)) in cam.events or any(e[:2]==('AUDIO',2) for e in cam.events)
        assert cam.get(cam.fw['SOUND_TABLE']+14,2)==65535
    # Page 1 and Format retain their native draw and OK handlers. All
    # other rows can be changed without entering Photo or arming USB.
    ui=cam.get(0x16ff4)
    cam.put(ui+24,0x210000);cam.put(0x210000,0x300000)
    cam.stub(0x17404,'NATIVE_DRAW');cam.stub(0x19270,'NATIVE_OK')
    cam.put(cam.get(0x7be4),0x10d)
    ids=m.mem_read(cam.get(0x1a56c),17)
    assert ids[:6]==bytes.fromhex('90918d8e8f92') and ids[16]==0x38
    for i,ident in enumerate(ids):
        cam.events.clear()
        cam.put(0x210080,i)
        m.mem_write(0x300000-4,b'HEAD'+bytes(25600)+b'TAIL')
        cam.run('date_page',0x10d,0x210100,0x210080)
        assert cam.get(cam.get(0x16ff0)+1,1)==17
        assert m.mem_read(0x300000-4,4)==b'HEAD' and m.mem_read(0x300000+25600,4)==b'TAIL'
        custom=6<=i<16
        frame=m.mem_read(0x300000,25600)
        check_scrollbar(frame,i)
        assert any(any(frame[y*320:y*320+308]) for y in range(80))==custom
        cam.put(0x210100+14,ident)
        for _ in range(3 if i in (6,9) else 2 if custom else 1):
            result=cam.run('date_ok',0x210100,1,0,0)
            if custom:assert result==255
        assert bool([e for e in cam.events if e[0]=='NATIVE_OK'])!=custom
        assert bool([e for e in cam.events if e[0]=='NATIVE_DRAW'])!=custom
    assert cam.get(cam.symbols['state']+23,1)==(exercise and target=='v008')
    # Nonzero back buffer offset, invalid saved cursor, and a patterned
    # background on both native pages. Only the six rightmost columns change.
    cam.put(0x210004,0x10000)
    for i in [0,5,16,255]:
        cam.put(0x210080,i)
        m.mem_write(0x310000-4,b'HEAD'+b'AB'*12800+b'TAIL')
        cam.run('date_page',0x10d,0x210100,0x210080)
        frame=m.mem_read(0x310000,25600)
        check_scrollbar(frame,i if i<17 else 0)
        assert all(frame[y*320:y*320+308]==b'AB'*154 for y in range(80))
        assert m.mem_read(0x310000-4,4)==b'HEAD' and m.mem_read(0x310000+25600,4)==b'TAIL'
    cam.put(0x210004,0)
    # Drive the reference firmware's actual cursor and OK dispatch. Stub
    # only display calls and stop at the original date / format handlers.
    for address in [0x17000,0x17070,0x1f60c,0x4ac,0xf0a24,0xf0a60]:
        cam.stub(address,'DISPLAY')
    cam.put(cam.get(0x1a574),0x10d)
    row,option=0x218000,0x218020
    cam.put(row,0);cam.put(option,255);cam.put(0x7d0000,0)
    cam.run(0x17900,0x10d,0,row)
    assert cam.get(cam.get(0x16ff0)+1,1)==17
    for pos in range(1,18):
        cam.run(0x1a03c,row,option,0x7002,0x10d)
        assert cam.get(row,1)==pos%17,(pos,cam.get(row,1))
        check_scrollbar(m.mem_read(0x300000,25600),pos%17)
        if pos in (5,6,7,8,9,10,11,12,13,14,15,16):
            initial_bytes=m.mem_read(cam.symbols['state']+20,7)
            for _ in range(3 if pos in (6,9) else 2 if pos not in (5,16) else 1):
                cam.events.clear()
                previous=cam.get(cam.symbols['state']+12)
                cam.run(0x1a260,row,option,0x10d,0)
                if pos in (5,16):
                    assert cam.last_stock_id==(0x92 if pos==5 else 0x38)
                    assert any(e[0]=='NATIVE_OK' for e in cam.events)
                    cam.put(option,255)
                else:
                    assert cam.get(cam.symbols['state']+12)==previous+1
                    assert cam.get(option,1)==255
                    assert not any(e[0]=='NATIVE_OK' for e in cam.events)
            assert m.mem_read(cam.symbols['state']+20,7)==initial_bytes
    cam.run(0x1a03c,row,option,0x7003,0x10d)
    assert cam.get(row,1)==16
    for s,k in [(0x102,0x70e1),(0x101,0x70e1),(0x10d,0x70e1),(0x104,0x7008)]:
        check(cam.key(s,48)==[k],(hex(s),cam.events))
    assert cam.key(0x102,4)==[0x7061]
    assert cam.key(0x102,48,0x778c)==[0x70e2]
    assert cam.key(0x102,48,0x7834)==[0x7064]
    assert cam.handle(0x70e1,0x10d)==0 and cam.get(0x240000)==0x7001
    cam.run('enter')
    assert cam.word('menu')==0
    assert cam.handle(0x7003)==1
    assert cam.handle(0x7001)==1 and cam.word('menu')==0xffffffff
    before=cam.get(cam.symbols['state']+21,1)
    assert cam.handle(0x70e1)==1
    assert cam.get(cam.symbols['state']+21,1)==(before+1)%3
    for mode in range(3):
        m.mem_write(cam.symbols['state']+21,bytes([mode]))
        for dark in range(2):
            cam.put(0x210000,dark)
            assert cam.run('decide',0x210000)==[dark,1,0][mode]
    for name in ('up','down'):
        expected=0
        for _ in range(15 if exercise else 16):
            expected=(expected+(1 if name=='up' else -1))%16
            if exercise and expected==1:expected=2 if name=='up' else 0
            cam.run(name)
            assert cam.word('active')==expected and cam.get(cam.fw['MODE_BYTE'],1)==(expected if expected<12 else 0)
    cam.run('down')
    assert cam.word('active')==15
    cam2=Camera(target,stock,dict(cam.card));cam2.run(0x21624)
    assert cam2.word('active')==15
    assert cam.run('raw_probe_hooked')==(target=='v008')
    if target=='v008':
        cam.stub(0x6d5c,'DC')
        assert cam.get(0x7a20)!=0xebfffccd
        cam.put(cam.symbols['menu'],1)
        if not exercise:assert cam.handle(0x7003)==1
        assert cam.handle(0x7003)==1 and cam.word('usb_shot')==1
        assert cam.handle(0x7001)==1
        cam.dc=1
        assert cam.run('usb_detect')==0
        # Run the actual cable debounce logic in the stock firmware.
        ctrl=cam.get(0x7a24+8-0x6f8)
        for i in range(20):cam.run(0x7a18,end=0x7a70)
        assert cam.get(ctrl+0x64)==0
        cam.put(cam.symbols['busy'],1)
        cam.ticks+=10000
        assert cam.run('usb_detect')==0
        cam.put(cam.symbols['busy'],0)
        cam.run('usb_saved')
        cam.ticks+=49;assert cam.run('usb_detect')==0
        cam.ticks+=1;assert cam.run('usb_detect')==1
        for i in range(20):cam.run(0x7a18,end=0x7a70)
        assert cam.get(ctrl+0x64)==1 and cam.word('usb_shot')==0
        cam.run('usb_arm',1);assert cam.word('usb_shot')==0
        cam.dc=0;cam.run('usb_arm',1)
        cam.dc=1;cam.ticks+=9001;assert cam.run('usb_detect')==1 and cam.word('usb_shot')==0
    m.mem_write(0x300000,b'\x80'*720000+b'END')
    cam.run('capture',0x300000,800,600,budget=200000000)
    assert m.mem_read(0x300000,4)!=b'\x80'*4 and m.mem_read(0x300000+720000,3)==b'END'
    # Sidecar metadata works independently of DNG capture.
    m.mem_write(cam.fw['PHOTO_PATH'],b'C:\\DCIM\\PICT0072.jpg\0')
    cam.card['DCIM\\PICT0072.jpg']=bytes(19234)
    cam.ticks=1200
    m.mem_write(cam.get(0x7344)+5,b'\x02')
    if target=='v008':cam.run('record_start',1077)
    cam.run('finish',0,0)
    assert cam.events[-1]==('CARD_SYNC',2,1) and cam.word('busy')==0
    rec=cam.saved['HMETA\\PICT0072.HMR']
    assert len(rec)==100 and rec[:4]==b'HMR1' and rec[16]==15
    assert rec[20:30]==b'AFTER DARK' and rec[96]==2 and rec[97]==int(target[1:])
    assert int.from_bytes(rec[8:12],'little')==19234
    assert int.from_bytes(rec[98:100],'little')==(123 if target=='v008' else 0)
    # A missing card or unexpected native call site must disable the flush.
    before=len(cam.events)
    m.mem_write(cam.fw['CARD_STATE']+4,b'\xff')
    cam.run('hm_commit')
    m.mem_write(cam.fw['CARD_STATE']+4,b'\0')
    instruction=cam.get(0x1d2d8)
    cam.put(0x1d2d8,0)
    cam.run('hm_commit')
    cam.put(0x1d2d8,instruction)
    assert len(cam.events)==before
    cam.run('record_select',0,800)
    m.mem_write(cam.fw['PHOTO_PATH'],b'C:\\DCIM\\PICT0073.jpg\0')
    cam.run('finish',0,0)
    assert 'HMETA\\PICT0073.HMR' not in cam.saved
    assert b'Ready.' in cam.saved['HACKLOG.TXT'] and b'failed at JPEG open' in cam.saved['HACKLOG.TXT']
    # The warning covers the middle of the viewfinder for 90 display frames.
    # It expires on draws, independently of the clock-based selector label.
    assert cam.word('notice')==90
    cam.put(cam.symbols['menu'],0xffffffff)
    for _ in range(90):cam.run('hm_hud',0x300000)
    assert cam.word('notice')==0
    for k in range(-1,10):
        cam.put(cam.symbols['menu'],k&0xffffffff)
        m.mem_write(0x300000-4,b'HEAD'+bytes(25600)+b'TAIL')
        cam.run('hm_screen',0x300000,1,2,3)
        cam.run('hm_hud',0x300000)
        assert m.mem_read(0x300000-4,4)==b'HEAD' and m.mem_read(0x300000+25600,4)==b'TAIL'
        assert any(m.mem_read(0x300000,25600))
    # Protect every stock pixel in the right gutter, occupied rows in the
    # left gutter and all of the viewfinder once the transient label fades.
    cam.put(cam.symbols['menu'],0xffffffff)
    cam.ticks+=300
    for flash in range(3):
        m.mem_write(cam.symbols['state']+21,bytes([flash]))
        cam.run('hm_hud',0x300000)
        cam.ticks+=300
        gutter=b''.join((bytes(32)+b'X'*16 if 56<=y<72 else b'X'*48 if y<13 or y>=65 else bytes(48))+b'P'*224+b'R'*48 for y in range(80))
        m.mem_write(0x300000,gutter);cam.run('hm_hud',0x300000)
        final=m.mem_read(0x300000,25600)
        assert all(final[i]==v for i,v in enumerate(gutter) if v)
        icon=b''.join(final[y*320:y*320+32] for y in range(56,72))
        assert icon==card['HACKMERA.DAT'][32+3*552+40:32+4*552]
        assert final!=gutter
    restore,=(output/'restore').glob('JH*')
    for test in ('missing','truncated','corrupt','bad-config','wrong-id','damaged-restore','wrong-restore','short-restore','restore'):
        tmp=dict(card)
        if test=='missing':del tmp['HACK.BIN']
        if test=='truncated':tmp['HACK.BIN']=tmp['HACK.BIN'][:1024]
        if test=='corrupt':tmp['HACK.BIN']=tmp['HACK.BIN'][:600]+b'BAD!'+tmp['HACK.BIN'][604:]
        if test=='bad-config':tmp['HACKMERA.DAT']=tmp['HACKMERA.DAT'][:-1]
        if test.endswith('restore'):
            tmp.pop('HACKMERA.DAT',None)
            data=bytearray(restore.read_bytes())
            if test=='damaged-restore':
                data[400],data[899]=data[899],data[400]
                if data==restore.read_bytes():data[0]^=1
            if test=='wrong-restore':
                other='v012' if target=='v008' else 'v008'
                data=next((LAB/'repos').glob('charmera-firmware-'+other+'*/*.bin')).read_bytes()[:len(data)]
            if test=='short-restore':data=data[:-512]
            tmp[restore.name]=bytes(data)
        c=Camera(target,stock,tmp)
        if test=='wrong-id':c.put(fwaddrs.BUILDS[target]['id'][0],0)
        check(c.run(0x21624,budget=40000000)==(1 if test=='restore' else 0),test)
        assert c.get(0x6514)==0x10d and c.get(0x7984)==0xea000018
    print('PASS',target,'custom settings' if exercise else 'defaults','loader, fallback, settings, keys, flash, all looks, JPEG hook, LCD bounds, restore',flush=True)
    if '--flash-model' in sys.argv and exercise:
        model=work/'before.dat'
        model.write_bytes(reference.read_bytes()[:0x169000].ljust(2097152,b'X'))
        for label,image in [('install',file),('restore',restore)]:
            nxt=work/(label+'.dat')
            subprocess.run([sys.executable,LAB/'repos/charmera-ex-raw-plus/tools/emulate_updater.py',image,'--flash',model,'--out',nxt],check=True,stdout=subprocess.DEVNULL)
            after=nxt.read_bytes()
            assert after[:0x169000]==image.read_bytes() and after[0x170000:0x180000]==b'\xff'*65536 and after[0x180000:]==b'X'*0x80000
            model=nxt
        assert after[:0x169000]==reference.read_bytes()[:0x169000]
        print('PASS',target,'simulated install and restore',flush=True)
if __name__=='__main__':
    for target in ['v008','v012']:
        for exercise_settings in [False,True]:
            with tempfile.TemporaryDirectory(dir=LAB) as tmp:
                exercise(target,next((LAB/'repos').glob('charmera-firmware-'+target+'*/*.bin')),Path(tmp),exercise_settings)
