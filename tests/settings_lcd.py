"""Read the actual 5x7 text drawn by both compiled menus at LCD resolution."""
from camera import Camera, LAB, check_scrollbar
from pathlib import Path
import tempfile, subprocess

def check_menu(cam, target, shortcut, row, enabled):
    screen=0x300000
    m=cam.mu
    m.mem_write(screen-4,b'HEAD'+b'AB'*12800+b'TAIL')
    if shortcut:
        cam.put(cam.get(0x7be4),0x102)
        cam.put(cam.symbols['menu'],row)
        cam.run('hm_hud',screen)
    else:
        cam.put(0x210080,row+6)
        cam.run('date_page',0x10d,0x210100,0x210080)
    frame=m.mem_read(screen,25600)
    assert m.mem_read(screen-4,4)==b'HEAD' and m.mem_read(screen+25600,4)==b'TAIL'
    if not shortcut:check_scrollbar(frame,row+6)
    pixels=memoryview(frame).cast('H')
    font=m.mem_read(cam.symbols['font'],40*7)
    def expect(x,y,s,ink,background):
        for ch in s:
            index=' -0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+/'.index(ch)
            for dy,bits in enumerate(font[7*index:7*index+7]):
                for dx in range(5):
                    actual=pixels[(y+dy)*160+x+dx]
                    assert actual==(ink if bits&(16>>dx) else background),(target,row,s,ch,x,y,actual)
            x+=6
    gold=0xf609
    expect(5,4,'CAMERA SETTINGS' if row<5 else 'SOUND SETTINGS',gold,0)
    if shortcut:expect(136,4,'1/2' if row<5 else '2/2',0xffff,0)
    else:expect(119,4,('%2d/17'%(row+7)),0xffff,0)
    raw='JPG ONLY' if target=='v012' else 'RAW + JPG' if enabled else 'JPG'
    detail='UNAVAILABLE' if target=='v012' else 'ON' if enabled else 'OFF'
    entries=[
        (17,'STARTUP MODE','VIDEO' if enabled else 'MENU'),
        (28,'PHOTO FORMAT',raw),
        (39,'EXTRA DETAIL',detail),
        (50,'PHOTO FLASH','AUTO' if enabled else 'OFF'),
        (61,'REMEMBER LAST FILTER','ON' if enabled else 'OFF'),
        (18,'STARTUP SOUND','ON' if enabled else 'LOCKED ON'),
        (31,'SHUTDOWN SOUND','OFF' if enabled else 'ON'),
        (44,'SHUTTER SOUND','ON' if enabled else 'OFF'),
        (57,'BUTTON CLICKS','OFF' if enabled else 'ON'),
        (70,'SYSTEM BEEP','ON' if enabled else 'OFF')]
    first=0 if row<5 else 5
    for i in range(first,first+5):
        y,label,value=entries[i]
        bg,ink=(0,0xffff) if i==row else (gold,0)
        expect(5,y,label,ink,bg)
        if i==4:expect(5,y+10,'OR FILM SIMULATION',ink,bg)
        x=149-6*len(value)
        assert 5+6*len(label)<x
        expect(x,y+(5 if i==4 else 0),value,gold if i==row else 0,bg)
    assert all(pixels[79*160+x]==gold for x in range(154))

def run(target,out):
    base=next((LAB/'repos').glob('charmera-firmware-'+target+'*/*.bin'))
    for enabled in (False,True):
        subprocess.run(['node','tests/generate.mjs',target,base,out]+(['--exercise'] if enabled else []),check=True)
        image=next((out/'install').glob('JH*')).read_bytes()
        card={f.name:f.read_bytes() for f in (out/'files').iterdir()}
        c=Camera(target,image,card)
        c.run(0x21624)
        c.put(c.get(0x16ff4)+24,0x210000)
        c.put(0x210000,0x300000)
        # Longest values and alternating sounds expose an off-by-one row mapping.
        c.mu.mem_write(c.symbols['state']+20,bytes([2,0,1,1,21,0,1] if enabled else [0,2,0,0,10,0,0]))
        for shortcut in (False,True):
            for row in range(10):check_menu(c,target,shortcut,row,enabled)
    print('PASS',target,'all 10 labels and values in Date & Time and Photo, selection, counters and LCD bounds')

if __name__=='__main__':
    for target in ['v008','v012']:
        with tempfile.TemporaryDirectory(dir=LAB) as d:run(target,Path(d))
