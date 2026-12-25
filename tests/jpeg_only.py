"""Run the v008 shutter, development, scaler setup and file callback.
The sensor, registers, allocator and card are models. No hardware is opened.
"""
from pathlib import Path
import struct,subprocess,tempfile
from unicorn.arm_const import UC_ARM_REG_R0,UC_ARM_REG_PC,UC_ARM_REG_LR
from camera import Camera,LAB
from chart import synthetic

SENSOR=0xd0800000
SCALER=0xd1300000
PARK=0xf8500000
FIRST=0x410000

class Sensor(Camera):
    def mode(self,value):
        self.put(0x1492ec,value)
        regs={0x018:0x8040,0xd0:0x1d3,0x180:0x3001e0,0x194:0x8f,0x228:0xa0,
              0x240:0xc320,0x300:PARK,0x304:0x258320,0x30c:0x258320,0x310:PARK,
              0x314:0,0x318:0,0x600:16,0x308:PARK,0x324:0,0xd8:1,0xdc:160,
              0xe0:960,0xe4:0,0xe8:720,0x208:0x1320,0x230:0x8a0}
        if value==0x50000:
            regs.update({0xd0:0x53,0x180:0x300180,0x194:0,0x240:0x4320,
                         0x304:0x2d0500,0x314:0x2d8320})
        else:assert value==0x50004
        for offset,n in regs.items():self.put(SENSOR+offset,n)
    def trap(self,m,pc,length,data):
        kind=self.io[pc]
        if kind=='DELAY':self.put(0x1492f0,self.get(0x1492f0)+1)
        if kind=='MODE':self.mode(self.reg(0))
        elif kind=='SENSOR':
            req=self.reg(0)
            dest=self.get(req+12)
            assert self.get(0x1492ec)==0x50000 and dest==self.word('raw_block')+65536
            assert self.get(req+4)==0x02d00500
            self.frames+=1
            m.mem_write(dest,self.raw)
            m.mem_write(0x149338,struct.pack('<6I',0x10a00,0x02d00500,0,dest,0x50000,0))
        elif kind!='DONE':return super().trap(m,pc,length,data)
        m.reg_write(UC_ARM_REG_R0,int(kind=='DONE'))
        m.reg_write(UC_ARM_REG_PC,m.reg_read(UC_ARM_REG_LR))

def run(work):
    ref=next((LAB/'repos').glob('charmera-firmware-v008*/*.bin'))
    subprocess.run(['node','tests/generate.mjs','v008',ref,work],check=True)
    samples,raw=synthetic()
    (work/'raw').write_bytes(raw)
    subprocess.run(['node','tests/parity.mjs',work],check=True)
    card={f.name:f.read_bytes() for f in (work/'files').iterdir()}
    card['RAWPAIR.TXT']=b'prior RAW session'
    card['RAW\\PICT0001.DNG']=b'prior DNG'
    c=Sensor('v008',next((work/'install').glob('JH*')).read_bytes(),card)
    m=c.mu
    c.frames=0;c.raw=raw
    m.mem_map(SENSOR,4096);m.mem_map(SCALER,4096)
    c.run(0x21624)
    assert c.get(c.symbols['state']+23,1)==0 and c.get(c.symbols['state']+26,1)==1
    c.mode(0x50004)
    c.put(0x1492e8,0x200000);c.put(0x200ebc,0xf71e0);c.put(0x10725c,1)
    for address in [0x32610,0x32808,0x32898,0x36130,0x36198,0xefa10,0xefa30,0x98324,
                    0x983cc,0x98790,0x979b8,0x97a30,0x993d4,0x99534,0x9a570,0x97c38,0x97690,0x97a48]:
        c.stub(address,'NOOP')
    c.stub(0x69fac,'MODE');c.stub(0x69fc4,'SENSOR');c.stub(0x6a064,'DONE')
    for address in [0xe331c,0xe3344]:c.stub(address,'NOOP')
    c.stub(0xe6988,'NEW');c.stub(0xe2e30,'RETURN')
    gp,dst,ctx=0x300000,0x710000,0x14ac30
    geom=struct.pack('<9I',800,600,1440,1080,gp,dst,32,0x22,0x6db18)
    start,end=0x2e0000,0x800000-40
    c.put(0x10b094+0x70,start);c.put(0x10b094+0x74,start);c.put(0x10b094+0x78,end+40)
    c.put(start,end)
    # First two shots are consecutive high-detail JPEGs. Third is a stock
    # filter, fourth is an explicit 800, fifth has no room for a larger frame.
    # Finally turn RAW on and off from the Date & Time row without rebooting.
    for number,(mode,detail,enough,width) in enumerate([(0,1,1,960),(15,1,1,960),
             (3,1,1,800),(0,0,1,800),(0,1,0,800),(15,1,1,960),(15,1,1,960)],2):
        c.events.clear()
        c.alloc=FIRST
        if number>=7:
            c.put(0x220000+14,0xe1)
            assert c.run('date_ok',0x220000,1,0,0)==255
        keep=number==7
        assert c.get(c.symbols['state']+23,1)==keep
        before={k:v for k,v in c.card.items() if k.startswith('RAW')}
        c.put(c.symbols['active'],mode)
        m.mem_write(c.symbols['state']+26,bytes([detail]))
        m.mem_write(ctx,geom)
        m.mem_write(gp,bytes([123])*720000+b'END!')
        old=c.frames
        wanted=bool(detail and mode!=3)
        assert c.run('pair_shutter',budget=100000000)==0
        assert c.frames-old==wanted and c.word('pending')==wanted
        assert sum(k=='PHOTO_SHUTTER' for k,a,b in c.events)==1
        assert c.get(0x1492ec)==0x50004 and not any(m.mem_read(0x149338,24))
        c.put(start+36,c.alloc if enough else end-64)
        c.run(0x6e0a0,0,budget=500000000)
        frame=c.get(SCALER+0x48)
        assert c.get(SCALER+0x20)==width-1 and c.get(SCALER+0x24)==width*3//4-1
        assert c.get(SCALER+8)&8191==1439 and c.get(SCALER+12)&8191==1079
        assert bytes(m.mem_read(ctx,36))==geom and m.mem_read(gp+720000,4)==b'END!'
        if wanted and mode==0:
            assert m.mem_read(frame,width*width*9//8)==(work/('base'+str(width))).read_bytes()
        path='DCIM\\PICT%04d.jpg'%number
        m.mem_write(c.fw['PHOTO_PATH'],('C:\\'+path+'\0').encode())
        c.card[path]=bytes(120001)
        c.ticks+=100
        c.run('finish',0,0,budget=300000000)
        record=c.saved['HMETA\\PICT%04d.HMR'%number]
        assert record[16]==mode and record[18]==keep and record[19]==(width==960)
        if mode==15:assert record[20:30]==b'AFTER DARK'
        if keep:
            dng=c.saved['RAW\\PICT0007.DNG']
            assert b'Hackmera2/960/15/AFTER DARK' in dng and dng.endswith(samples.tobytes())
            assert b'verify+dng' in c.saved['RAWPAIR.TXT']
        else:
            assert {k:v for k,v in c.saved.items() if k.startswith('RAW')}==before
        assert not any(c.word(k) for k in ('busy','pending','raw_alloc','quarantined'))
        freed=[a for k,a,b in c.events if k=='FREE']
        if wanted:assert freed.count(FIRST)==1
        if width==960:assert freed.count(frame)==1
        print('PASS mode',mode,'detail',detail,'space',enough,'width',width,'DNG saved',keep,flush=True)
    # A sensor that is not ready before the request can still use stock JPEG.
    c.put(0x10725c,0)
    c.events.clear()
    old=c.frames
    assert c.run('pair_shutter')==0 and c.frames==old and not c.word('busy')
    assert sum(k=='PHOTO_SHUTTER' for k,a,b in c.events)==1
    print('PASS native JPEG fallback before sensor request')

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=LAB) as tmp:run(Path(tmp))
