"""Simulate the complete native frame finish and actual scaler programming at both sizes."""
import tempfile,struct,subprocess,sys,os
from pathlib import Path
from camera import Camera,LAB,ROOT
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
    direct='--direct' in sys.argv
    symbols=None
    if direct:
        env=os.environ.copy()
        local=LAB/'cross/usr'
        if local.is_dir():
            env['PATH']=str(local/'bin')+':'+env['PATH']
            env['LD_LIBRARY_PATH']=str(local/'lib/x86_64-linux-gnu')+':'+env.get('LD_LIBRARY_PATH','')
        subprocess.run([sys.executable,ROOT/'firmware/build_payload.py','--fw','v008','--bench-direct','-o',work/'direct.lab'],env=env,check=True)
        symbols=work/'direct.map'
        card['HACK.BIN']=(work/'direct.lab').read_bytes()
    for enough in [True,False]:
        c=Camera('v008',next((work/'install').glob('JH*')).read_bytes(),dict(card),symbols)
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
        if direct:
            from unicorn import UC_HOOK_CODE
            calls=[]
            def trace(m,pc,size,user):calls.append(pc)
            for address in (0x6c204,0x6e0a0,0x6beec):
                m.hook_add(UC_HOOK_CODE,trace,begin=address,end=address)
            for address in (0xefa10,0xefa30):c.stub(address,'NOOP')
            assert c.get(0x6df60)!=0xeafe8218
            c.put(0x10726c,7);c.put(0x149368,0)
            # If no RAW is pending, the original code must still issue its request.
            c.put(c.symbols['pending'],0)
            c.run(0x6df60,ctx-4)
            assert calls==[0x6c204] and c.get(0x149368,1)==8
            calls.clear();c.put(0x149368,0);c.put(c.symbols['pending'],1)
            c.run(0x6df60,ctx-4,budget=500000000)
            assert calls==[0x6e0a0,0x6beec] and c.get(0x149368,2)==0,calls
            print('PASS native request for JPEG only, zero second sensor requests for a valid RAW')
        else:
            assert c.get(0x6df60)==0xeafe8218
            c.run(0x6e0a0,0,budget=500000000)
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
