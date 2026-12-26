#include "mods.h"
/* Keep the factory logo intact. Only delayed startup audio uses this hook. */
#define POST ((int(*)(u32,u32))(FW_ID_WORD==0xda8e5?0x8f308:0x8f730))
static int launch(u32 q,u32 screen){
    if(RAM32(0x61bc)==0xe3a00001 && (state.sounds&1))
        ((int(*)(int))0x1e850)(2);
    return POST(q,screen);
}
void hm_boot(void){
    if(RAM32(0x61bc)==0xe3a00001)
        patch32(0x6388,FW_ID_WORD==0xda8e5?0xeb0223de:0xeb0224e8,branch(0x6388,(u32)launch));
}
