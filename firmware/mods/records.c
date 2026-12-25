/* Pair JPEG-only captures with their rendering settings. Never modify a JPEG. */
#include "mods.h"

typedef struct {
    u32 header,hash,bytes,id;
    u8 mode,flash,raw,large;
    char name[20];
    Look look;
    Extra extra;
    u8 bars,target,reserved[2];
} Record;
_Static_assert(sizeof(Record)==100,"record format");
static Record shot;
static int ready;

void record_select(int n,int width){
    ready=0;
    if(n<0 || n>=12+config.count)return;
    shot=(Record){.header=0x31524d48,.mode=n,.id=n,.flash=state.flash,
        .raw=state.raw,.large=width==960,.bars=255,.target=FW_ID_WORD==0xda8e5?8:12};
    if(n>=12){
        const Film *film=&config.list[n-12];
        shot.id=film->id;
        for(int i=0;i<20;i++)shot.name[i]=film->name[i];
        shot.look=film->look;
        shot.extra=grades[n-12];
    }
    ready=1;
}
void record_finish(u32 status){
    if(!ready)return;
    ready=0;
    if(status || CARD_OUT)return;
    const char *path=(const char *)FW_PHOTO_PATH;
    static const char pattern[]="C:\\DCIM\\PICT0000.JPG";
    char out[]="C:\\HMETA\\PICT0000.HMR";
    for(int i=0;i<20;i++){
        if(i>=12 && i<16){
            if(path[i]<'0' || path[i]>'9')return;
            out[i+1]=path[i];
        }else if(path[i]!=pattern[i] && !(i>=17 && path[i]==pattern[i]+32))return;
    }
    if(path[20])return;
    u32 st[16]={0};
    int fd=fw_open(path,O_RDONLY);
    if(fd<0)return;
    int bad=((int(*)(int,void*))FW_FSTAT)(fd,st);
    fw_close(fd);
    if(bad || !st[1])return;
    shot.bytes=st[1];
    if(NOW()>500 && RAM32(0x7344)==(shot.target==8?0xffa10:0xffa38)){
        u8 bars=*(volatile u8 *)(RAM32(0x7344)+5);
        if(bars<4)shot.bars=bars;
    }
    shot.hash=hash32(&shot.bytes,sizeof(shot)-8);
    fd=fw_open(out,O_CREATE_TRUNC_RW);
    if(fd<0 && ((int(*)(const char *))FW_MKDIR)("C:\\HMETA")>=0)fd=fw_open(out,O_CREATE_TRUNC_RW);
    if(fd<0){notice=90;return;}
    int ok=fw_write(fd,&shot,sizeof(shot))==sizeof(shot);
    fw_delay(2);
    if(fw_close(fd)||!ok)notice=90;
}
