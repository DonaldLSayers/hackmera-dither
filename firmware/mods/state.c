#include "mods.h"

Config config;
Extra grades[16];
State state;
volatile int active,busy,notice;
static u16 initial[5];
static const u8 offsets[5]={6,8,14,4,12};
u32 hash32(const void *start,u32 n) {
    u32 h=2166136261u;
    const u8 *p=start;
    while(n--)h=(h^*p++)*16777619u;
    return h;
}
int hm_read(const char*path,void*buf,int n) {
    int fd=fw_open(path,O_RDONLY);
    if(fd<0)return 0;
    u8 extra;
    int ok=fw_read(fd,buf,n)==n && fw_read(fd,&extra,1)==0;
    fw_close(fd);
    return ok;
}
int hm_config(void) {
    int fd=fw_open("C:\\HACKMERA.DAT",O_RDONLY);
    if(fd<0)return 0;
    int ok=fw_read(fd,&config,sizeof(config))==sizeof(config);
    u32 h=hash32(&config.count,sizeof(config)-8);
    if(ok && config.version==0x32464d48){
        ok=fw_read(fd,grades,sizeof(grades))==sizeof(grades);
        const u8 *p=(const u8*)grades;
        for(u32 i=0;i<sizeof(grades);i++)h=(h^p[i])*16777619u;
    }else if(config.version!=0x31464d48)ok=0;
    u8 extra;
    ok=ok && fw_read(fd,&extra,1)==0;
    fw_close(fd);
    if(!ok || config.hash!=h || config.count>16 || config.start>2 || config.flash>2 ||
       !(config.mask&1) || (config.reserved[3] && config.reserved[3]!=(FW_ID_WORD==0xda8e5?8:12)))return 0;
    for(int i=0;i<config.count;i++){
        Film *f=&config.list[i];
        if(!(f->id>>31) || f->name[19] || f->look.size<1 || f->look.size>4) return 0;
    }
    return 1;
}
static const char paths[2][16]={"C:\\HMST0.DAT","C:\\HMST1.DAT"};
/* The stock photo task flushes drive C before our files exist. A close can
   leave the directory entry in the FAT cache. Repeat the verified drive
   operation once after the last close, before allowing a USB handoff. */
void hm_commit(void){
    if(!CARD_OUT && RAM32(0x1d2d4)==0xe3a00002 &&
       RAM32(0x1d2d8)==branch(0x1d2d8,FW_CARD_SYNC) && RAM32(FW_CARD_SYNC)==0xe92d4010)
        ((void(*)(int))FW_CARD_SYNC)(2);
}
void hm_store(void) {
    if(CARD_OUT)return;
    ++state.seq;
    state.hash=hash32(&state.config,sizeof(state)-8);
    int fd=fw_open(paths[state.seq&1],O_CREATE_TRUNC_RW);
    if(fd<0){notice=90;return;}
    int ok=fw_write(fd,&state,sizeof(state))==sizeof(state);
    fw_delay(3);
    if(fw_close(fd)||!ok)notice=90;
    hm_commit();
}
void hm_sound(void) {
    for(int i=0;i<5;i++){
        volatile u16 *p=(volatile u16 *)(FW_SOUND_TABLE+offsets[i]);
        *p=state.sounds&(1<<i)?initial[i]:65535;
    }
}
void hm_load(void) {
    state=(State){.header=0x31534d48,.config=config.hash,.raw=config.raw,.start=config.start,
       .flash=config.flash,.remember=config.remember,.sounds=config.sounds,.detail=config.reserved[1]==1};
    for(int i=0;i<4;i++)state.id|=(u32)config.reserved[8+i]<<(8*i);
    for(int i=0;i<2;i++){
        State tmp;
        if(hm_read(paths[i],&tmp,sizeof(tmp)) && tmp.header==state.header &&
           tmp.config==config.hash && tmp.hash==hash32(&tmp.config,sizeof(tmp)-8) &&
           tmp.start<3 && tmp.flash<3 && tmp.video<3 && tmp.detail<2 && tmp.seq>state.seq)state=tmp;
    }
    if(FW_ID_WORD!=0xda8e5)state.raw=state.detail=0;
    active=0;
    if(state.remember){
        if(state.id<12 && (config.mask&(1<<state.id)))active=state.id;
        for(int i=0;i<config.count;i++)if(config.list[i].id==state.id)active=i+12;
    }
    for(int i=0;i<5;i++)initial[i]=*(volatile u16 *)(FW_SOUND_TABLE+offsets[i]);
    hm_sound();
    if(state.start)RAM32(FW_NEXT_STATE_LITERAL)=state.start==1?0x102:0x101;
}
