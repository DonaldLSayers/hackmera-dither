"""Run Kodak's settings check, startup and date conversion in both install images.
Only the RTC bus, storage and unrelated peripherals are simulated.
"""
from datetime import datetime, timedelta
from pathlib import Path
import struct
import subprocess
import tempfile
from camera import Camera, LAB, UC_ARM_REG_R0, UC_ARM_REG_PC, UC_ARM_REG_LR

EPOCH = datetime(2025, 1, 1)
SP = 0x7d0000
CALENDAR = 0x280000

class Clock(Camera):
    def __init__(self, target, image, card, instant, settings=None):
        super().__init__(target, image, card)
        self.mu.mem_map(0xc0040000, 0x1000)
        self.pack = image[0x141400:]
        assert self.pack[:4] == b'GPRS'
        self.settings = settings if settings is not None else bytes([255])*512
        self.counter = bytearray(((int((instant-EPOCH).total_seconds())<<15) + 123).to_bytes(6,'little'))
        self.writes = []
        self.stub(0x1ae8, 'SETTINGS')
        self.stub(0x23cdc, 'OPEN_PACK')
        self.stub(0xf02ac if target=='v008' else 0xf06f0, 'READ_PACK')
        self.stub(0x2e778, 'RTC_READ')
        self.stub(0x2e9b0, 'RTC_WRITE')
        for address in (0x8b1c, 0x2e750, 0x2e76c, 0x36214):
            self.stub(address, 'UNRELATED')

    def trap(self, m, pc, length, data):
        kind = self.io[pc]
        a, b, c = (self.reg(i) for i in range(3))
        if kind == 'SETTINGS':
            assert (a,c)==(0,1)
            m.mem_write(b,self.settings)
        elif kind == 'OPEN_PACK':
            self.put(self.get(0x237ec)+8,0x240000)
            m.mem_write(0x240000,self.pack[:320])
        elif kind == 'READ_PACK':
            assert c==512
            m.mem_write(b,self.pack[a:a+c])
        elif kind == 'RTC_READ':
            assert 0x30<=a<=0x35
            m.mem_write(b,bytes([self.counter[a-0x30]]))
        elif kind == 'RTC_WRITE':
            assert 0x10<=a<=0x15
            self.writes.append(a)
            self.counter[a-0x10]=b
        else:
            return super().trap(m,pc,length,data)
        m.reg_write(UC_ARM_REG_R0,0)
        m.reg_write(UC_ARM_REG_PC,m.reg_read(UC_ARM_REG_LR))

    def boot(self):
        # The native startup task reads settings, handles an erased sector,
        # then initialises the real time clock before the SD loader can run.
        self.run(0x24dd0,end=0x24df0)
        return self.now()

    def now(self):
        assert self.run(0x7d4,CALENDAR)==0
        fields = struct.unpack('<6I',self.mu.mem_read(CALENDAR,24))
        return datetime(*reversed(fields))

    def saved_settings(self):
        addr = self.get(0x1f89c)
        self.run(0x1f95c,addr,252,addr+252)
        return bytes(self.mu.mem_read(addr,512))

    def set_time(self, at):
        # Same native setter as the Date & Time menu.
        self.mu.mem_write(SP,struct.pack('<3I',at.month,at.year,0))
        assert self.run(0xa30,at.second,at.minute,at.hour,at.day)==0
        assert self.now()==at

def check(target, work):
    base = next((LAB/'repos').glob('charmera-firmware-'+target+'*/*.bin'))
    subprocess.run(['node','tests/generate.mjs',target,base,work],check=True)
    image = next((work/'install').glob('JH*')).read_bytes()
    restored = next((work/'restore').glob('JH*')).read_bytes()
    card = {f.name:f.read_bytes() for f in (work/'files').iterdir()}
    sample = datetime(2026,12,31,23,59,58)
    stock = Clock(target,restored,{},sample)
    assert stock.boot()==EPOCH and stock.writes==list(range(0x10,0x16))
    settings = stock.saved_settings()
    stock.set_time(sample)
    assert int.from_bytes(stock.counter,'little')==int((sample-EPOCH).total_seconds())<<15
    for instant in [sample,datetime(2028,2,29,10,5,7),datetime(2025,1,1,1,37,42),EPOCH]:
        c = Clock(target,image,card.copy(),instant)
        before = bytes(c.counter)
        observed = c.boot()
        assert observed==instant and not c.writes and bytes(c.counter)==before,(target,instant,observed,c.writes)
        assert c.saved_settings()==settings
        assert c.run(0x21624)==0 and b'Ready.' in c.card['HACKLOG.TXT']
        assert c.now()==instant and not c.writes
    # A card-only update on an older install also keeps the clock running.
    old = bytearray(image)
    old[0x1fae8:0x1faec]=restored[0x1fae8:0x1faec]
    for installed in (bytes(old),image):
        c = Clock(target,installed,card.copy(),sample+timedelta(seconds=5),settings)
        assert c.boot()==datetime(2027,1,1,0,0,3)
        assert c.run(0x21624)==0 and b'Ready.' in c.card['HACKLOG.TXT']
        assert not c.writes and c.now()==datetime(2027,1,1,0,0,3)
        c.set_time(datetime(2028,5,10,18,4,36))
        assert c.writes==list(range(0x10,0x16))
    print('PASS',target,'full install, clock retention, card update, manual setting and stock reset')

if __name__=='__main__':
    for target in ('v008','v012'):
        with tempfile.TemporaryDirectory(dir=LAB) as root:
            check(target,Path(root))
