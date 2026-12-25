#include "mods.h"
/* The original single-frame startup is left intact. Optional additional frames
   come from the SD card after storage-ready. Use the same free display buffer
   queue and tagged addresses as the original startup code. */
#define POST ((int(*)(u32,u32))(FW_ID_WORD==0xda8e5?0x8f308:0x8f730))
static void animate(void){
    int fd=fw_open("C:\\HMINTRO.DAT",O_RDONLY);
    if(fd<0)return;
    u32 h[3];
    if(fw_read(fd,h,12)==12 && h[0]==0x31414d48 && h[1]>=1 && h[1]<=8 && h[2]>=8 && h[2]<=25){
        u16 *p=fw_malloc(25600);
        if(p){
            for(u32 i=0;i<h[1];i++){
                if(fw_read(fd,p,25600)!=25600)break;
                u32 *slot=((u32*(*)(u32))0x144b0)(RAM32(0x6090));
                if(!slot)break;
                slot[1]=0;
                ((void(*)(void*,void*,u32))0x360)((void*)slot[0],p,25600);
                POST(RAM32(RAM32(0x60a4)),(u32)slot | 0x1000000);
                fw_delay(h[2]);
            }
            HEAP_FREE(p);
        }
    }
    fw_close(fd);
}
static int launch(u32 q,u32 screen){
    if(RAM32(0x61bc)==0xe3a00001 && (state.sounds&1))
        ((int(*)(int))0x1e850)(2);
    if(config.reserved[0])animate();
    return POST(q,screen);
}
void hm_boot(void){
    if(config.reserved[0] || RAM32(0x61bc)==0xe3a00001)
        patch32(0x6388,FW_ID_WORD==0xda8e5?0xeb0223de:0xeb0224e8,branch(0x6388,(u32)launch));
}
