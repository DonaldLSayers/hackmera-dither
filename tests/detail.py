"""Simulate the complete native frame finish and actual scaler programming at both sizes."""
import tempfile,struct,subprocess
from pathlib import Path
from camera import Camera,LAB
from chart import synthetic

def fnv(data):
    h=2166136261
    for b in data:h=((h^b)*16777619)&0xffffffff
    return h

def run(work):
    samples, raw=synthetic()
    ref=next((LAB/'repos').glob('charmera-firmware-v008*/*.bin'))
    subprocess.run(['node','tests/generate.mjs','v008',ref,work,'--exercise'],check=True)
    (work/'raw').write_bytes(raw)
    subprocess.run(['node','tests/parity.mjs',work],check=True)
    card={f.name:f.read_bytes() for f in (work/'files').iterdir()}
    data=bytearray(card['HACKMERA.DAT'])
    data[17]=1
    struct.pack_into('<I',data,4,fnv(data[8:]))
    card['HACKMERA.DAT']=bytes(data)
    for enough in [True,False]:
        c=Camera('v008',next((work/'install').glob('JH*')).read_bytes(),dict(card))
        m=c.mu;c.run(0x21624)
        assert c.get(0x6e128)!=0xeafff76f
        inp,gp,dst,mmio,ctx=0x200000,0x540000,0x710000,0xd1300000,0x14ac30
        m.mem_map(mmio,0x1000)
        m.mem_write(inp,raw)
        # Allocator list as seen by the bounded free-space probe.
        start,end=0x410000,0x800000-40
        c.put(0x10b094+0x70,start)
        c.put(0x10b094+0x74,start)
        c.put(0x10b094+0x78,end+40)
        c.put(start,end);c.put(start+36,start+36 if enough else end-64)
        block=inp-65536
        for offset in [0,65536+1600*728]:
            m.mem_write(block+offset,b''.join(struct.pack('<I',((i*0x9E3779B1)&0xffffffff)^0x5A5AA5A5) for i in range(offset//4,offset//4+16384)))
        h=2166136261
        for off in range(0,1600*728,1024):h=((h^c.get(inp+off))*16777619)&0xffffffff
        for name,val in [('pending',1),('raw_block',block),('raw_sample',h),('busy',1),('active',12)]:
            c.put(c.symbols[name],val)
        for address in [0x32610,0x32808,0x32898,0x36130,0x36198]:c.stub(address,'NOOP')
        geom=struct.pack('<9I',800,600,1440,1080,gp,dst,32,0x22,0x6db18)
        m.mem_write(ctx,geom)
        m.mem_write(gp,bytes([99])*720000+b'END!')
        c.run(0x6e0a0,0,budget=350000000)
        width=960 if enough else 800
        frame=c.get(mmio+0x48)
        assert (frame!=gp)==enough
        assert bytes(m.mem_read(ctx,36))==geom
        assert c.get(mmio+0x20)==width-1 and c.get(mmio+0x24)==width*3//4-1
        assert c.get(mmio+0x28)==dst and c.get(mmio)&1
        assert c.get(mmio+8)&8191==1439 and c.get(mmio+12)&8191==1079
        assert bytes(m.mem_read(frame,width*width*9//8))==(work/('film'+str(width))).read_bytes()
        assert m.mem_read(gp+720000,4)==b'END!' and m.mem_read(inp,len(raw))==raw
        if enough:assert m.mem_read(gp,720000)==bytes([99])*720000
        c.run('detail_release',0)
        if enough:assert ('FREE',frame) in [(k,a) for k,a,b in c.events]
        print('PASS native scaler',width,'source, 1440 × 1080 destination, stock context restored',flush=True)

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=LAB) as d:run(Path(d))
