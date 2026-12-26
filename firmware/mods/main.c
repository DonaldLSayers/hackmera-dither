/* Hackmera SD extension. Native mode numbers never exceed 11. */
#include "mods.h"

extern int hm_config(void);
extern void hm_load(void);
static volatile int menu_on_entry;
volatile int menu=-1;
static int dirty;
static int receive(void *q,u32 *msg,void *data,int size);
static void select_film(int n){
    active=n;
    MODE=n<12?n:0;
    state.id=n<12?(u32)n:config.list[n-12].id;
    ((void(*)(int))FW_SETTER)(MODE<4?MODE:0);
}
static void enter(void){
    menu=menu_on_entry?0:-1;
    menu_on_entry=0;
    select_film(active);
}
static void move(int direction){
    if(busy)return;
    int n=active,end=12+config.count;
    do{
        n+=direction;
        if(n<0)n=end-1;
        if(n==end)n=0;
    }while(n<12 && !(config.mask&(1<<n)));
    select_film(n);
    if(state.remember) hm_store();
}
static void down(void){move(-1);}
static void up(void){move(1);}

int hm_flash(const volatile u8 *dark) {
    return state.flash==1 || (!state.flash && *dark);
}
static int decide(const volatile u8 *dark) {return busy?0:hm_flash(dark);}
static void finish(u32 status,u32 file){
    busy=1;
    ((void(*)(u32,u32))FW_PHOTO_FINISH)(status,file);
    record_finish(status);
    detail_release(status);
    raw_probe_finish(status);
    hm_commit();
    usb_saved();
    busy=0;
}
static int capture(u8 *buf,int w,int h){
    int n=active;
    if(w==800 && h==600 && buf){
        u8 *larger=detail_buffer(buf);
        int from_raw=larger!=0;
        if(larger){buf=larger;w=960;h=720;}
        else from_raw=raw_develop(buf,w,h);
        record_select(n,w);
        if(n>=12 && n<12+config.count) hm_grade(buf,w,h,&config.list[n-12].look,&grades[n-12]);
        else if(from_raw){
            if(n>=1&&n<=3){
                static const Look base[3]={{.warmth=16,.size=1},{.warmth=-16,.size=1},{.saturation=-100,.size=1}};
                hm_apply(buf,w,h,&base[n-1]);
            }else if(n>=8 && n<=11){
                static const u8 t[4][3]={{76,85,255},{27,255,108},{207,55,158},{206,118,128}};
                const u8 *tone=t[n-8];
                for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2){
                    u8 *p=buf+(y/2)*3*w+x;
                    int bright=p[0]+p[1]+p[2*w]+p[2*w+1]>=496;
                    p[0]=p[1]=p[2*w]=p[2*w+1]=bright?tone[0]:0;
                    p[w]=bright?tone[1]:128;p[w+1]=bright?tone[2]:128;
                }
            }
        }
        raw_graded();
    }
    return ((int(*)(u8*,int,int))FW_STOCK_OVERLAY)(buf,w,h);
}

enum { HOLD_PLAY=0x70e1, HOLD_UP=0x70e2 };
static void post(u32 queue,u32 code){
    ((int(*)(u32,u32,u32,u32,u32))0x25990)(queue,code,0,0,0);
}
__attribute__((used,noinline)) static void held_play(u32 queue,u32 screen){
    if(screen==0x102 || screen==0x10d || screen==0x101)post(queue,HOLD_PLAY);
}
/* Only the unused hold branch reaches here. Return to the original key-counter
   reset, keeping the native stack and the gallery delete branch intact. */
__attribute__((naked,noinline)) static void held(void){
    __asm__ volatile ("bl held_play\nmov ip,#0x7900\nadd pc,ip,#0xec\n");
}
static int held_up(void){
    int blocked=((int(*)(void))(FW_ID_WORD==0xda8e5?0x60690:0x60a10))();
    if(!blocked && SCREEN==0x102)post(RAM32(RAM32(0x735c)),HOLD_UP);
    return blocked;
}

static void change_row(int at,int d,int direct){
    int row=row_id(at);
    if(row==9 && raw_probe_hooked())state.detail=!state.detail;
    if(row==0)state.start=(state.start+d+3)%3;
    if(row==1 && raw_probe_hooked()){
        int mode=direct?!state.raw:((usb_waiting()?2:state.raw)+d+3)%3;
        state.raw=mode!=0;
        raw_probe_set(state.raw);
        usb_arm(mode==2);
    }
    if(row==2)state.flash=(state.flash+d+3)%3;
    if(row==3)state.remember=!state.remember;
    if(row>=4 && row<=8 && (row!=4 || RAM32(0x61bc)==0xe3a00001)){
        state.sounds^=1u<<(row-4);hm_sound();
    }
    if(direct)hm_store();else dirty=1;
}
static void close_menu(void){menu=-1;if(dirty){hm_store();dirty=0;}}
int handle(u32 *msg,int screen){
    u32 k=*msg;
    if(screen==0x10d && k==HOLD_PLAY){
        /* Enter Photo through the same screen transition as the first home item. */
        *(volatile u8 *)(RAM32(0x25058)+1)=1;
        menu_on_entry=1;*msg=0x7001;return 0;
    }
    if(screen==0x101 && k==HOLD_PLAY) {
#ifdef HM_TEST_VIDEO_LIGHT
        state.video=(state.video+1)%3;
        LIGHT(state.video==1 || (!state.video && *(volatile u8*)RAM32(0x1e184)),2);
#else
        notice=60;  /* sustained lamp operation needs physical qualification */
#endif
        return 1;
    }
    if(screen!=0x102)return 0;
    if(k==HOLD_PLAY || k==HOLD_UP){
        if(busy || *(volatile u8*)FW_PHOTO_BUSY)return 1;
        if(menu>=0)close_menu();
        else if(k==HOLD_UP)menu=0;
        else {state.flash=(state.flash+1)%3;hm_store();}
        return 1;
    }
    if(menu<0)return 0;
    if(k==0x7003 || k==0x7002){change_row(menu,k==0x7003?1:-1,0);return 1;}
    if(k==0x7061){menu=(menu+1)%10;return 1;}
    if(k==0x7001){close_menu();return 1;}
    if(k==0x7063 || k==0x7006 || k==0x5014)close_menu();
    return 0;
}
static int receive(void *q,u32 *msg,void *data,int size){
    for(;;){
        int r=((int(*)(void*,u32*,void*,int))FW_RECEIVE)(q,msg,data,size);
        if(r==-1 || !handle(msg,SCREEN))return r;
    }
}

/* The stock Date & Time renderer is hard-coded for six clock rows and
   one Format page. Keep those draw paths exactly seven items long. Only
   expand the range used by the stock cursor after drawing the current page. */
static const u8 items[18]={0x90,0x91,0x8d,0x8e,0x8f,0x92,
    0xe0,0xe1,0xe2,0xe3,0xe4,0xe5,0xe6,0xe7,0xe8,0xe9,0x38,0};
static void date_page(u32 screen,u16 *label,u8 *cursor){
    volatile u8 *count=(volatile u8 *)(RAM32(0x16ff0)+1);
    u32 ui=RAM32(0x16ff4);
    u32 *buf=(u32*)RAM32(ui+0x18);
    u8 at=*cursor;
    if(at>=17){*cursor=0;at=0;}
    *count=7;
    u16 *frame=(u16*)(buf[0]+buf[1]);
    if(at>=6 && at<16){
        date_settings(frame,at-6);
    }else{
        u8 format=6;
        ((void(*)(u32,u16*,u8*))0x17404)(screen,label,at==16?&format:cursor);
    }
    date_scrollbar(frame,at);
    *count=17;
}
static u32 date_ok(u16 *item,u32 phase,u32 arg,u32 extra){
    int id=item[7];
    if(id>=0xe0 && id<=0xe9 && phase==1){
        change_row(id-0xe0,1,1);
        return 0xff;
    }
    return ((u32(*)(u16*,u32,u32,u32))0x19270)(item,phase,arg,extra);
}
static int install(int apply){
    /* All-or-nothing validation before any stock code is changed. */
#define CALL(a,w,target) do {if(RAM32(a)!=(u32)(w))return 0;if(apply)RAM32(a)=branch(a,(u32)target);}while(0)
    u32 original=FW_ID_WORD==0xda8e5?0xffcba:0xffce2;
    if(RAM32(0x1a56c)!=original || RAM32(0x178b0)!=original ||
       RAM32(0x16ff0)!=(FW_ID_WORD==0xda8e5?0x110244:0x10ff44) ||
       RAM32(0x16ff4)!=RAM32(0x16ff0)-32)return 0;
    for(int i=0;i<7;i++)if(*(volatile u8*)(original+i)!=items[i==6?16:i])return 0;
    CALL(0x17a50,0xebfffe6b,date_page);
    CALL(0x1a028,0xebfff4f5,date_page);
    CALL(0x1a2f8,0xebfffbdc,date_ok);
    if(apply)RAM32(0x1a56c)=(u32)items;
    /* The return address used by the delete handler depends on the native
       stack layout. Check both the prologue and the 0x5005 dispatch. */
    if(RAM32(0x28a4)!=0xe92d40f0 || RAM32(0x28a8)!=0xe24dd01c ||
       RAM32(0x5e30)!=branch(0x5e30,0x28a4) ||
       RAM32(0x91a4)!=(FW_ID_WORD==0xda8e5?0x10cee8:0x10cbe8))return 0;
    CALL(0x28f0,branch(0x28f0,FW_UNLINK),delete_current);
    CALL(FW_PHOTO_FILM_ENTRY_CALL,FW_WORD_PHOTO_FILM_ENTRY_CALL,enter);
    CALL(FW_FILM_DOWN_CALL,FW_WORD_FILM_DOWN_CALL,down);
    CALL(FW_FILM_UP_CALL,FW_WORD_FILM_UP_CALL,up);
    CALL(FW_CAPTURE_OVERLAY_CALL,FW_WORD_CAPTURE_OVERLAY_CALL,capture);
    CALL(FW_PHOTO_FINISH_CALL,FW_WORD_PHOTO_FINISH_CALL,finish);
    CALL(FW_FLASH_READ_1,0xe5d00000,decide);
    CALL(FW_FLASH_READ_2,0xe5d00000,decide);
    if(RAM32(0x9b74)!=(FW_ID_WORD==0xda8e5?0x10d100:0x10ce00))return 0;
    CALL(0x15bc0,branch(0x15bc0,0x153cc),hm_playback);
    CALL(0x162f8,0xebfff851,hm_hud);
    CALL(FW_PREVIEW_DRAW_CALL,FW_WORD_PREVIEW_DRAW_CALL,hm_screen);
    CALL(FW_RECEIVE_CALL,FW_WORD_RECEIVE_CALL,receive);
    CALL(0x2511c,0xeb000248,receive);
    CALL(0x1c518,0xeb002549,receive);
    if(FW_ID_WORD==0xda8e5){CALL(0x7a20,0xebfffccd,usb_detect);}
    CALL(0x7828,FW_ID_WORD==0xda8e5?0xeb016398:0xeb016478,held_up);
    CALL(0x7984,0xea000018,held);
    return 1;
#undef CALL
}
/* The mount task sets its drive byte at 0x3068, calls us at 0x3070 and
   only posts 0x5013 to the UI at 0x3148. CARD_OUT can still be stale here.
   Read the geometry of the mounted drive without scanning the FAT. */
static void log_volume(void){
    u32 fn=FW_CARD_GEOMETRY,table=RAM32(fn+0x6c);
    u32 mounted=RAM32(0x31ac);
    if(mounted!=(FW_ID_WORD==0xda8e5?0x10b4e7:0x10b1e7) || *(volatile u8*)mounted!=2 ||
       RAM32(fn)!=0xe083c203 || RAM32(fn+0x68)!=0xe8bd8010 ||
       table!=(FW_ID_WORD==0xda8e5?0x1a8bdc:0x1a88dc))return;
    u32 drive=RAM32(table+2*0x110+0x108);
    if(drive!=(FW_ID_WORD==0xda8e5?0x1a89fc:0x1a86fc) || *(volatile u8*)drive!=2)return;
    u32 count=0,sectors=0,bytes=0;
    ((void(*)(u32*,u32*,u32*,int))fn)(&count,&sectors,&bytes,2);
    if(bytes!=512 || !count || count>0x0ffffff5 || !sectors ||
       sectors>128 || (sectors&(sectors-1)))return;
    log_printf("Volume %d clusters of %d bytes.\r\n",count,sectors*bytes);
}
int main(u32 base){
    if(!FW_IS_TARGET())return 0;
    if(restore_apply())return 0;
    log_printf("Hackmera %s %s at %08x\r\n",(u32)CEX_VERSION,(u32)FW_BUILD_NAME,base);
    if(!hm_config())log_printf("HACKMERA.DAT invalid or missing. Stock mode.\r\n");
    else if(!install(0) || RAM32(0x6514)!=0x10d)log_printf("Unexpected firmware. Stock mode.\r\n");
    else{
        hm_load();
        install(1);
        raw_probe_apply();
        detail_install();
        hm_boot();
        log_volume();
        /* Only acknowledge the exact settings that passed validation and loaded. */
        log_printf("Applied config %08x.\r\n",config.hash);
        log_printf("Sensor family %s. Deferred power sound %d.\r\n",(u32)(FW_ID_WORD==0xda8e5?"SP140A":"OV9732"),RAM32(0x61bc)==0xe3a00001);
        log_printf("Ready. Films %d. RAW support %d. Startup %d.\r\n",config.count,raw_probe_hooked(),state.start);
    }
    log_flush();
    hm_commit();
    return 0;
}
