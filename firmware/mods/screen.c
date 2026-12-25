#include "mods.h"
#include "font.h"

extern volatile int menu;
#define YELLOW 0xf609
static void fill(u16 *f,int x,int y,int w,int h,u16 c){
    for(int j=0;j<h;j++)for(int i=0;i<w;i++)f[(y+j)*160+x+i]=c;
}
static void text(u16 *f,int x,int y,const char *s,u16 c){
    while(*s && x<=155){
        const u8 *g=font[glyph(*s++)];
        for(int j=0;j<7;j++)for(int i=0;i<5;i++)
            if(g[j]&(16>>i))f[(y+j)*160+x+i]=c;
        x+=6;
    }
}
static const char labels[][12]={"START IN","RAW + JPG","FLASH","REMEMBER","POWER ON","POWER OFF","SHUTTER","BUTTONS","BEEP"};
static const char flashes[][5]={"AUTO","ON","OFF"};
static const char starts[][6]={"MENU","PHOTO","VIDEO"};
static void settings(u16 *f,int row){
    int first=row/3*3;
    fill(f,0,0,160,80,YELLOW);
    fill(f,0,0,160,15,0);
    text(f,6,4,"SETTINGS",YELLOW);
    char pg[4]={'1'+first/3,'/','3',0}; text(f,136,4,pg,0xffff);
    for(int i=first;i<first+3;i++){
        int y=19+(i-first)*16;
        int on=i>=4?(state.sounds&(1<<(i-4))):i==3?state.remember:state.raw;
        const char *v=i==0?starts[state.start]:i==2?flashes[state.flash]:
            i==1&&!raw_probe_hooked()?"N/A":i==1&&usb_waiting()?"USB": i==4&&RAM32(0x61bc)!=0xe3a00001?"FIXED":on?"ON":"OFF";
        if(i==row)fill(f,3,y-2,154,12,0xff42);
        text(f,8,y,labels[i],0);text(f,112,y,v,0);
    }
    text(f,5,70,"PLAY NEXT  SHUTTER SAVE",0);
}
static int clip(int k,int n){return k>n?n:k<0?0:k;}
static void preview(u16 *f,const Look *p){
    /* Fast approximation for the small LCD. JPEG and web use the full pipeline. */
    for(int y=0;y<80;y++)for(int x=24;x<136;x++){
        int pix=f[y*160+x],r=pix>>11,g=(pix>>6)&31,b=pix&31;
        int mid=(r+2*g+b)/4;
        int offset=(p->brightness>>3)+(((mid-16)*p->contrast)>>7)+((p->fade*(31-mid))>>8);
        r=clip(r+offset+(((r-mid)*p->saturation)>>7)+(p->warmth>>2)+(p->red>>3),31);
        g=clip(g+offset+(((g-mid)*p->saturation)>>7)-(p->tint>>3)+(p->green>>3),31);
        b=clip(b+offset+(((b-mid)*p->saturation)>>7)-(p->warmth>>2)+(p->blue>>3),31);
        f[y*160+x]=(r<<11)|(g<<6)|b;
    }
}
void hm_screen(u16 *f,u32 a,u32 b,u32 c,u32 d){
    int screen=SCREEN,n=active;
    int photo=screen==0x102,custom=photo&&n>=12&&n<12+config.count;
    Film *film=custom?config.list+n-12:0;
    if(custom)preview(f,&film->look);
    ((void(*)(void *,u32,u32,u32,u32))FW_PREVIEW_DRAW)(f,a,b,c,d);
    int row=menu;
    if(photo && row>=0 && row<=8){settings(f,row);return;}
    if(!photo && screen!=0x101)return;
    if(custom){
        for(int i=0;i<256;i++)if(film->icon[i])f[(28+i/16)*160+4+(i&15)]=film->icon[i];
        fill(f,24,69,114,11,0);text(f,25,71,film->name,0xffff);
    }
    if(photo){
        fill(f,136,35,24,12,0);
        text(f,136,37,flashes[state.flash],YELLOW);
        if(state.raw){fill(f,0,48,23,11,0);text(f,2,50,usb_waiting()?"USB":"RAW",0xffff);}
        if(busy){fill(f,53,35,54,12,0);text(f,62,37,"SAVING",YELLOW);}
    }
    if(notice>0){notice--;fill(f,20,29,120,18,0);text(f,31,34,photo?"CHECK CARD / RAW":"VIDEO LIGHT OFF",YELLOW);}
}
