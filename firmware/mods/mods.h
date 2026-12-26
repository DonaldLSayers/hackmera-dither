#ifndef HACKMERA_MODS
#define HACKMERA_MODS
#include "fw.h"
#include "../core/film.h"
typedef struct { u32 id; char name[20]; Look look; u16 icon[256]; } Film;
typedef struct { u32 version,hash; u8 count,start,flash,remember,raw,sounds; u16 mask; u8 reserved[16]; Film list[16]; } Config;
_Static_assert(sizeof(Film)==552 && sizeof(Config)==8864,"card layout");
typedef struct {u32 header,hash,config,seq,id;u8 start,flash,remember,raw,sounds,video,detail,res;} State;
/* Show the JPEG source size beside the RAW switch, then the audio rows. */
static inline int row_id(int at){return at<2?at:at==2?9:at-1;}
extern State state;
extern Config config;
extern Extra grades[16];
void record_start(u32 ticks);
void record_select(int n,int width);
void record_finish(u32 status);
int hm_read(const char *path,void *buf,int n);
int delete_current(const char *path);
void date_settings(u16 *f,int row);
void date_scrollbar(u16 *f,int at);
u32 hash32(const void *,u32);
extern volatile int active,busy,notice;
int restore_apply(void);
void raw_probe_apply(void);
void raw_probe_set(int);
int raw_probe_hooked(void);
void raw_probe_finish(u32 status);
void raw_graded(void);
void detail_install(void);
int detail_requested(void);
u8 *detail_buffer(u8 *native);
void detail_release(u32 status);
int raw_headroom(u32 bytes);
int raw_develop(u8 *,int,int);
void usb_arm(int requested);
int usb_waiting(void);
int usb_detect(void);
void usb_saved(void);
int hm_flash(const volatile u8 *);
void hm_hud(u16 *);
void hm_playback(u16 *,u16 *,u32,u32);
void hm_screen(u16*,u32,u32,u32,u32);
void hm_store(void);
void hm_commit(void);
void hm_sound(void);
void hm_boot(void);
#define MODE (*(volatile u8 *)FW_MODE_BYTE)
#define SCREEN (*(volatile u16 *)RAM32(0x7be4))
#define CARD_OUT (*(volatile u8 *)(FW_CARD_STATE+4)==255)
#define NOW ((u32(*)(void))FW_TICKS)
#define HEAP_FREE ((void(*)(void*))FW_FREE)
#define LIGHT ((void(*)(int,int))FW_LED)
static inline u32 branch(u32 a,u32 dest){return 0xeb000000u|(((dest-a-8)>>2)&0xffffff);}
#endif
