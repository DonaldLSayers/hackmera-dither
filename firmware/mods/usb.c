/*
 * One tethered shot. Leave actual charging, host negotiation and disk transfers
 * to the camera. Defer only the cable detection used to enter USB mode. The
 * camera owns the card until the capture task has closed all files. Never ask
 * the host and the camera to write to the same mounted volume.
 */
#include "mods.h"

/* Report the running build through the standard 16-byte disk model field.
 * The USB driver reads its INQUIRY response from RAM. Leave device IDs,
 * serial number, storage endpoints and the webcam configuration alone.
 * The final two characters describe battery bars at handoff, never live.
 */
#define INQUIRY (FW_ID_WORD==0xda8e5?0xf3768u:0xf3bacu)
static int usb_disk_screen(u32 picture,u32 frame,u32 description,u32 mode) {
    volatile u8 *name=(volatile u8 *)(INQUIRY+16);
    u8 bars=255;
    if(NOW()>500 && RAM32(0x7344)==(FW_ID_WORD==0xda8e5?0xffa10:0xffa38))
        bars=*(volatile u8 *)(RAM32(0x7344)+5);
    name[15]=bars<4?'0'+bars:'-';
    return ((int(*)(u32,u32,u32,u32))0x185c8)(picture,frame,description,mode);
}
void usb_identify(void){
    const char *model=FW_ID_WORD==0xda8e5?"Hackmera v008 B-":"Hackmera v012 B-";
    volatile u8 *name=(volatile u8 *)(INQUIRY+16);
    if(RAM32(0x2a144)!=INQUIRY || RAM32(0x6ac8)!=INQUIRY ||
       RAM32(0x2a0e8)!=0xe59f0054 || RAM32(0x2a0ec)!=0xe5840020 ||
       RAM32(0x21f44)!=0xe28f00c0 || RAM32(0x21f4c)!=0xe3a04000 ||
       RAM32(INQUIRY)!=0x8000 || RAM32(INQUIRY+4)!=31)return;
    for(int i=0;i<16;i++)if(name[i]!="USB-MSDC DISK A "[i])return;
    if(!patch32(0x21f48,0xebffd99e,branch(0x21f48,(u32)usb_disk_screen)))return;
    for(int i=0;i<16;i++)name[i]=model[i];
}

volatile int usb_shot;
static volatile u32 started, closed;
enum { IDLE, ARMED, FLUSH };
#define DC_IN ((int (*)(void))0x6d5c)
int usb_waiting(void){return usb_shot==ARMED;}
void usb_arm(int requested){
    if(usb_shot==FLUSH || busy)return;
    if(requested && raw_probe_hooked() && SCREEN==0x102 && !CARD_OUT && !DC_IN()){
        started=NOW();
        usb_shot=ARMED;
    }else usb_shot=IDLE;
}
void usb_saved(void){
    if(usb_shot==ARMED){
        closed=NOW();
        usb_shot=FLUSH;
    }
}
int usb_detect(void){
    int dc=DC_IN();
    if(usb_shot==IDLE)return dc;
    if(busy)return 0;
    u32 t=NOW();
    if(usb_shot==ARMED && SCREEN==0x102 && !CARD_OUT && t-started<9000u)return 0;
    if(usb_shot==FLUSH && t-closed<50u)return 0;
    usb_shot=IDLE;
    return dc;
}
