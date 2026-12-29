"""Game Boy and palette modes: compiled ARM against WASM, the capture hook, the live view, speed and stack."""
import json,struct,subprocess,sys,tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from unicorn import UC_HOOK_BLOCK
from camera import Camera,ROOT,LAB
from chart import synthetic

SHARDS=3
COUNTED=('960-0-2','960-0-4','960-1-2','960-2-1','960-2-0')
LAST=SHARDS+len(COUNTED)
def prepare(target,work):
    _,raw=synthetic();(work/'raw').write_bytes(raw)
    base=next((LAB/'repos').glob('charmera-firmware-'+target+'*/*.bin'))
    subprocess.run(['node','tests/generate.mjs',target,base,work],check=True)
    subprocess.run(['node','tests/retro.mjs',work,target],check=True)
def run(target,work,part):
    """Compare photos in every part but the last, which checks keys, capture and the live view."""
    card={f.name:f.read_bytes() for f in (work/'files').iterdir()}
    card['HACKMERA.DAT']=(work/'HACKMERA.DAT').read_bytes()
    c=Camera(target,next((work/'install').glob('JH*')).read_bytes(),card);m=c.mu
    c.run(0x21624)
    assert b'Films 9' in c.card['HACKLOG.TXT'] or b'Ready' in c.card['HACKLOG.TXT'],c.card['HACKLOG.TXT']
    n=0;TOP,DEEP=0x7d0000,8192
    def count(m,pc,size,user):
        nonlocal n
        n+=size//4
    def start():
        nonlocal n
        n=0;m.mem_write(TOP-DEEP,b'\xa5'*DEEP)
    def stack():
        used=m.mem_read(TOP-DEEP,DEEP)
        return DEEP-next(i for i,b in enumerate(used) if b!=0xa5)
    # A Python call for every block is slow, so only processes that report numbers
    # count. Keep the callback trivial: reading registers in it crashes Unicorn.
    if part>=SHARDS:m.hook_add(UC_HOOK_BLOCK,count);m.ctl_flush_tb()
    gp,lk,ex=0x500000,0x7c0000,0x7c0100
    m.mem_write(ex,bytes(40));c.put(0x7d0000,ex) # fifth argument
    cost={}
    named={f"{k['width']}-{k['mode']}-{k['size']}":k for k in json.loads((work/'cases.json').read_text())}
    plain=[k for k in named if k not in COUNTED]
    for name in plain[part::SHARDS] if part<SHARDS else COUNTED[part-SHARDS:part-SHARDS+1]:
        case=named[name]
        w=case['width'];size=w*w*3//4*3//2
        m.mem_write(gp-4,b'HEAD'+(work/f'base{w}').read_bytes()+b'TAIL')
        m.mem_write(lk,struct.pack('16b',*case['look']))
        start()
        assert c.run('hm_grade',gp,w,w*3//4,lk,budget=400000000)==1
        assert bytes(m.mem_read(gp,size))==(work/('want-'+name)).read_bytes(),name
        assert m.mem_read(gp-4,4)==b'HEAD' and m.mem_read(gp+size,4)==b'TAIL'
        cost[name]=(n,stack())
    if part<LAST:return cost,None
    m.mem_write(lk,struct.pack('16b',*([0]*10+[22,2]+[0]*4)))
    m.mem_write(gp,(work/'base960').read_bytes());start()
    c.run('hm_grade',gp,960,720,lk,budget=400000000);cost['film grain 960']=(n,stack())
    # Arrow keys: only Normal and the six new modes. Then the real capture hook.
    c.put(c.get(0x7be4),0x102)
    seen=[]
    for i in range(10):c.run('up');seen.append(c.word('active'))
    assert seen==[12,13,14,15,16,17,18,19,20,0],seen
    c.stub(0xe331c,'NOOP')
    for i in range(7):
        c.put(c.symbols['active'],12+i)
        m.mem_write(gp,(work/'base800').read_bytes())
        c.run('capture',gp,800,600,budget=400000000)
        assert bytes(m.mem_read(gp,720000))==(work/f'film{i}').read_bytes(),i
    # Live view from a synthetic 112 x 80 scene
    frame=0x300000;lcd=[];views=[]
    px=[0]*12800
    for y in range(80):
        for x in range(112):
            r,g,b=(x*31//111,y*31//79,(x+y)*31//190)
            if (x-56)**2+(y-40)**2<400:r=g=b=8+(x+y)//10
            px[y*160+24+x]=r<<11|g<<6|b
    scene=struct.pack('<12800H',*px)
    for i in range(7):
        c.put(c.symbols['active'],12+i);worst=0
        for t in range(6):
            m.mem_write(frame-4,b'HEAD'+scene+b'TAIL');start()
            c.run('hm_screen',frame,0,0,0,budget=60000000)
            if t==0:first=n
            else:worst=max(worst,n)
            assert m.mem_read(frame-4,4)==b'HEAD' and m.mem_read(frame+25600,4)==b'TAIL'
        out=struct.unpack('<12800H',m.mem_read(frame,25600))
        assert all(out[y*160+x]==0 for y in range(80) for x in [*range(24),*range(136,160)])
        colours={out[y*160+x] for y in range(80) for x in range(24,136)}
        assert 2<=len(colours)<=(4 if i<3 else 32),(i,len(colours))
        lcd.append((first,worst,stack(),len(colours)));views.append(bytes(m.mem_read(frame,25600)))
    # An ordinary film for comparison
    c.put(c.symbols['config']+32+24+10,0);m.mem_write(c.symbols['config']+32+24,b'\x0a\x0a'+bytes(8)+b'\0');m.mem_write(frame,scene)
    c.put(c.symbols['active'],12);n=0;c.run('hm_screen',frame,0,0,0);plain=n
    return cost,(views,plain,lcd)
if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=LAB) as d, ProcessPoolExecutor(12) as pool:
        works={t:Path(d)/t for t in ('v008','v012')}
        for w in works.values():w.mkdir()
        list(pool.map(prepare,works,works.values()))
        jobs={t:[pool.submit(run,t,w,p) for p in range(LAST+1)] for t,w in works.items()}
        for target,parts in jobs.items():
            results=[j.result() for j in parts]
            cost={k:v for r in results for k,v in r[0].items()}
            views,plain,lcd=results[-1][1]
            assert len(cost)==34,len(cost)
            assert all(cost[k][0]>5e6 for k in COUNTED) and plain>1e5,'instruction counter'
            print('PASS',target,len(cost)-1,'mode, size and width combinations equal to the browser, 7 captures, 7 live views')
            print(' photo instructions (stack):',{k:f'{v/1e6:.1f}M ({s})' for k,(v,s) in cost.items() if k in COUNTED or k.startswith('film')})
            print(' live view instructions: ordinary film %.2fM; new modes first/then/stack/colours'%(plain/1e6),[(f'{a/1e6:.2f}M',f'{b/1e6:.2f}M',s,k) for a,b,s,k in lcd])
            if len(sys.argv)>1:Path(sys.argv[1]).write_bytes(b''.join(views))
