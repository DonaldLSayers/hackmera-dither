"""Model the native FAT directory cache with one sector and a mock block device.
Run the original close and drive-sync code. Only descriptor lookup, directory
sector lookup, calendar, locks and the block device are supplied here.
"""
import struct
from pathlib import Path
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_ARM, UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_R0,UC_ARM_REG_R1,UC_ARM_REG_R2,UC_ARM_REG_SP,UC_ARM_REG_LR,UC_ARM_REG_PC

ROOT=Path(__file__).resolve().parents[1]
def exercise(target):
    blob=next((ROOT/'.research/repos').glob('charmera-firmware-'+target+'*/*.bin')).read_bytes()[512:]
    later=target=='v012'
    io=0x428 if later else 0
    fs=0x440 if later else 0
    m=Uc(UC_ARCH_ARM,UC_MODE_ARM)
    m.mem_map(0,0x800000)
    m.mem_write(0,blob)
    def get(a,n=4):return int.from_bytes(m.mem_read(a,n),'little')
    def put(a,v,n=4):m.mem_write(a,v.to_bytes(n,'little'))
    def stub(a,v=0):
        def trap(m,pc,size,user):
            if callable(v):v()
            else:m.reg_write(UC_ARM_REG_R0,v)
            m.reg_write(UC_ARM_REG_PC,m.reg_read(UC_ARM_REG_LR))
        m.hook_add(UC_HOOK_CODE,trap,begin=a,end=a)
    def run(a,arg):
        m.reg_write(UC_ARM_REG_R0,arg)
        m.reg_write(UC_ARM_REG_SP,0x760000)
        m.reg_write(UC_ARM_REG_LR,0x770000)
        m.emu_start(a,0x770000,count=100000)
        assert m.reg_read(UC_ARM_REG_PC)==0x770000
        return m.reg_read(UC_ARM_REG_R0)
    descriptor,drive,sector,driver=0x300000,0x310000,0x320000,0x330000
    put(descriptor,1,2)
    put(descriptor+4,1,2)
    put(descriptor+0x60,drive)
    put(descriptor+0x5c,2)
    put(descriptor+0x58,3,2)
    put(drive,2,1)
    put(drive+2,512,2)
    put(drive+0x5c,1,1)
    m.mem_write(descriptor+8,b'PICT0072HMR'+bytes([0x20])+bytes(16)+struct.pack('<I',100))
    put(sector,sector);put(sector+4,sector)
    put(sector+8,2,1);put(sector+9,0x24,1);put(sector+12,42)
    put(get(0xe92dc+fs),sector)
    put(get(0xe92e0+fs)+8,driver)
    put(driver+8,1,1)
    put(driver+0x1c,0x340000);put(driver+0x20,0x340004)
    writes=[]
    def write():
        assert m.reg_read(UC_ARM_REG_R0)==42 and m.reg_read(UC_ARM_REG_R1)==1
        writes.append(bytes(m.mem_read(m.reg_read(UC_ARM_REG_R2),512)))
        m.reg_write(UC_ARM_REG_R0,0)
    stub(0x340000,write);stub(0x340004)
    for a in [0xe331c,0xe3344,0xe3194,0xe3264]:stub(a+io)
    stub(0xe94f8+fs,descriptor);stub(0xe8858+fs)
    stub(0xee764 if later else 0xee320,sector)
    # Stock finish flushes the JPEG before Hackmera adds a separate file.
    sync=0xe23cc+io
    assert get(0x1d2d4)==0xe3a00002 and get(0x1d2d8)==0xeb000000|((sync-0x1d2e0)//4)
    run(sync,2)
    assert not writes
    assert run(0xe28e0+io,1)==0
    entry=sector+0x18+3*32
    assert m.mem_read(entry,11)==b'PICT0072HMR' and get(entry+28)==100
    assert not writes and get(sector+9,1)&0x40
    run(sync,2)
    assert len(writes)==1 and writes[0][96:128]==m.mem_read(entry,32)
    assert not get(sector+9,1)&0x40
    run(sync,2)
    assert len(writes)==1
    print('PASS',target,'native close leaves only a cached directory entry, drive sync commits it once')
if __name__=='__main__':
    for v in ['v008','v012']:exercise(v)
