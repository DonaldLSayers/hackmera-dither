/* Game Boy Camera and palette dither modes, after PixelBoy (Donald L Sayers).
 *
 * GB mode ports gbcam.c's HARDWARE style: auto-exposure, the M64282FP sensor
 * and MAC-GBD model with edge enhancement, then the camera ROM's 4 x 4 x 3
 * threshold matrix. The matrix ranges and order come from gb-photo:
 *   MIT License, Copyright (c) 2022 Toxa. See NOTICE.
 * Dither mode ports dithercam.c: nearest palette colour, 2 dr2 + 4 dg2 + 3 db2,
 * with Bayer 8 x 8, Sierra Lite or Atkinson at 75 % strength.
 *
 * Integers only. Works in place on GP420, one row of cells at a time.
 * A negative grain value selects a mode, so the card format is unchanged:
 *   -1-(mode*32+palette), mode 0 GB, 1 Bayer, 2 Sierra Lite, 3 Atkinson
 * and the grain size chooses the cell size. Size 4 in GB mode is the original
 * 128 x 112 picture in a border. */
#include "film.h"
#include "retro_data.h"
/* Two pixels at once. Frames start on an even address. */
typedef u16 __attribute__((may_alias)) pair;
static inline int clip8(int x){return x<0?0:x>255?255:x;}
static inline int luma3(const u8 *c){return (77*c[0]+150*c[1]+29*c[2]+128)>>8;}

/* Contrast 7, the stock camera's setting. Bright and dim scenes. */
static const u8 ranges[2][4]={{0x89,0x92,0xa2,0xd2},{0x8c,0x98,0xac,0xeb}};
static const u8 order4[16]={0,12,3,15,8,4,11,7,2,14,1,13,10,6,9,5};

int hm_retro_mode(int grain){return grain<0?(-1-grain)>>5:-1;}
static int threshold(int dim,int step,int at){
    int a=ranges[dim][step],b=ranges[dim][step+1];
    return (a*16+(b-a)*order4[at])>>4;
}
/* 0 is the lightest shade, 3 the darkest. */
void hm_gb_matrix(u8 *m,int dim){
    for(int j=0;j<16;j++)for(int s=0;s<3;s++)*m++=threshold(dim,s,j);
}
/* Exposure in eighths of a stop, 0.25x to 32x. 256 is 1x. */
static int gain_at(int step){
    static const u8 eighths[8]={128,140,152,166,181,197,215,235};
    return eighths[step&7]<<(step>>3)>>1;
}
int hm_gb_dim(int step){return gain_at(step)>=3072;}
/* Sensor value on the MAC-GBD's voltage scale. Black is code 112. */
void hm_gb_curve(u8 *lut,int step){
    int g=gain_at(step);
    for(int i=0;i<256;i++)lut[i]=clip8(128+(((i*g)>>8)-128)/8);
}
/* Auto-exposure. gbcam converges on a mean shade of 1.5 in the middle of the
 * frame over several frames. A still has one, so solve for it directly. */
int hm_gb_exposure(const u16 *hist){
    u8 dark[2][144];
    u32 total=0;
    for(int i=0;i<256;i++)total+=hist[i];
    for(int d=0;d<2;d++)for(int c=0;c<144;c++){
        int n=0;
        for(int j=0;j<16;j++)for(int s=0;s<3;s++)n+=c+112<threshold(d,s,j);
        dark[d][c]=n;
    }
    int step=0;
    for(;step<56;step++){
        int g=gain_at(step);
        const u8 *d=dark[g>=3072];
        u32 sum=0;
        for(int i=0;i<256;i++)if(hist[i])sum+=hist[i]*d[clip8(128+(((i*g)>>8)-128)/8)-112];
        if(sum<=total*24)break;
    }
    return step;
}
/* M64282FP edge enhancement at 50 %, truncated toward zero. */
int hm_gb_edge(int p,int around){return clip8(128+(6*(p-128)-(around-512))/2);}
const u8 *hm_palette(int grain,int *count){
    int code=-1-grain,p=code&31;
    if(code<32){*count=4;return gb_rgb[p<GB_PALETTES?p:0];}
    if(p>=DC_PALETTES)p=0;
    *count=dc_start[p+1]-dc_start[p];
    return dc_rgb[dc_start[p]];
}
int hm_nearest(const u8 *pal,int count,int r,int g,int b){
    int best=0;u32 low=~0u;
    for(int i=0;i<count;i++,pal+=3){
        /* Most colours are already too far away in green alone. */
        int dg=g-pal[1];
        u32 d=4*dg*dg;
        if(d>=low)continue;
        int dr=r-pal[0],db=b-pal[2];
        d+=2*dr*dr+3*db*db;
        if(d<low){low=d;best=i;}
    }
    return best;
}
/* Bayer 8 x 8 from bit interleaving, 0..63, equal to PixelBoy's table. */
int hm_bayer8(int x,int y){
    int n=0;x^=y;
    for(int i=0;i<3;i++)n=n<<2|((x>>i)&1)<<1|((y>>i)&1);
    return n;
}
static void paint(u8 *gp,int w,int x0,int y0,int n,const u8 *t){
    int pairs=!((x0|n)&1),two=t[0]*0x101;
    for(int y=y0;y<y0+n;y++){
        u8 *p=gp+(y/2)*3*w+(y&1)*2*w+x0,*end=p+n;
        if(pairs)for(;p<end;p+=2)*(pair *)p=two;
        else while(p<end)*p++=t[0];
    }
    for(int y=(y0+1)/2;y<(y0+n+1)/2;y++)for(int x=(x0+1)/2;x<(x0+n+1)/2;x++){
        u8 *c=gp+(3*y+1)*w+2*x;
        c[0]=t[1];c[1]=t[2];
    }
}
/* Mean Y of one cell, plus mean Cb and Cr when wanted. */
static void cell(const u8 *gp,int w,int x0,int y0,int n,int *out,int colour){
    int l=0,u=0,v=0,k=0;
    for(int y=y0;y<y0+n;y++){
        const u8 *p=gp+(y/2)*3*w+(y&1)*2*w+x0;
        for(int x=0;x<n;x++)l+=p[x];
    }
    out[0]=(l+n*n/2)/(n*n);
    if(!colour)return;
    for(int y=(y0+1)/2;y<(y0+n+1)/2;y++)for(int x=(x0+1)/2;x<(x0+n+1)/2;x++,k++){
        const u8 *c=gp+(3*y+1)*w+2*x;
        u+=c[0];v+=c[1];
    }
    out[1]=(u+k/2)/k;out[2]=(v+k/2)/k;
}
/* Edge enhancement, threshold matrix and palette for one row of cells. */
static void shade(u8 *gp,int w,int left,int top,int n,int cols,int y,const u8 *up,const u8 *now,
                  const u8 *next,const u8 *m,int dim,u8 (*tone)[3]){
    for(int x=0;x<cols;x++){
        const u8 *t=m+((y&3)*4+(x&3))*3;
        int c=now[x];
        if(!dim)c=hm_gb_edge(c,now[x?x-1:x]+now[x<cols-1?x+1:x]+up[x]+next[x]);
        paint(gp,w,left+x*n,top,n,tone[c<t[0]?3:c<t[1]?2:c<t[2]?1:0]);
    }
}
/* The real thing: 128 x 112 from the full-height 8:7 crop, as gbcam_downsample
 * does, framed in the darkest shade. One dot is 6 pixels at 960 and 5 at 800,
 * so exactly 9 in the 1440 x 1080 JPEG. The codes wait in the top rows of the
 * frame, which have been read by then and only hold border. */
static void original(u8 *gp,int w,int h,const u8 *lut,const u8 *m,int dim,u8 (*tone)[3]){
    int cw=h*8/7,x0=(w-cw)/2,n=w/160,left=(w-128*n)/2,top=(h-112*n)/2;
    for(int y=0;y<112;y++)for(int x=0;x<128;x++){
        int a=y*h/112,b=(y+1)*h/112,c=x0+x*cw/128,d=x0+(x+1)*cw/128,sum=0;
        for(int j=a;j<b;j++){
            const u8 *p=gp+(j/2)*3*w+(j&1)*2*w;
            for(int i=c;i<d;i++)sum+=p[i];
        }
        gp[y*128+x]=lut[sum/((b-a)*(d-c))];
    }
    for(int y=0;y<112;y++){
        const u8 *now=gp+y*128;
        shade(gp,w,left,top+y*n,n,128,y,y?now-128:now,now,y<111?now+128:now,m,dim,tone);
    }
    for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2)
        if(y<top||y>=h-top||x<left||x>=w-left)paint(gp,w,x,y,2,tone[3]);
}
int hm_cell(int w,int size){
    static const u8 cells[2][4]={{4,5,8,10},{4,6,8,12}};
    return cells[w==960][(size-1)&3];
}
int hm_retro(u8 *gp,int w,int h,const Look *look){
    int mode=hm_retro_mode(look->grain),count,v[3];
    if(mode<0)return 1;
    const u8 *pal=hm_palette(look->grain,&count);
    int n=hm_cell(w,look->size),cols=w/n,rows=h/n;
    u8 tone[64][3];
    for(int i=0;i<count;i++){
        const u8 *c=pal+3*i;
        tone[i][0]=luma3(c);
        tone[i][1]=clip8(128+((-43*c[0]-85*c[1]+128*c[2]+128)>>8));
        tone[i][2]=clip8(128+((128*c[0]-107*c[1]-21*c[2]+128)>>8));
    }
    if(!mode){
        u16 *hist=hm_shared.hist;
        u8 lut[256],m[48];
        for(int i=0;i<256;i++)hist[i]=0;
        /* The part of the frame the camera ROM meters */
        for(int y=0;y<48;y++)for(int x=0;x<48;x++){
            const u8 *p=gp+(h*2/7+y*h*3/7/48)/2*3*w+(w*5/16+x*w*3/8/48)/2*2;
            hist[(p[0]+p[1]+p[2*w]+p[2*w+1]+2)>>2]++;
        }
        int step=hm_gb_exposure(hist),dim=hm_gb_dim(step);
        hm_gb_curve(lut,step);
        hm_gb_matrix(m,dim);
        if((look->size&3)==0){original(gp,w,h,lut,m,dim,tone);return 1;}
        /* Read one row of cells ahead, so painting never touches an input. */
        u8 (*ring)[960]=hm_shared.lines;
        for(int y=0;y<=rows;y++){
            u8 *next=ring[y%3];
            if(y<rows)for(int x=0;x<cols;x++){cell(gp,w,x*n,y*n,n,v,0);next[x]=lut[v[0]];}
            if(!y)continue;
            const u8 *now=ring[(y+2)%3];
            shade(gp,w,0,(y-1)*n,n,cols,y-1,y>1?ring[(y+1)%3]:now,now,y<rows?next:now,m,dim,tone);
        }
        return 1;
    }
    /* Errors in 1/16 level. Two spare columns keep the edges simple. */
    int16_t (*err)[244][3]=hm_shared.err;
    for(int j=0;j<3;j++)for(int x=0;x<244;x++)for(int k=0;k<3;k++)err[j][x][k]=0;
    for(int y=0;y<rows;y++){
        int16_t (*a)[3]=err[y%3]+1,(*b)[3]=err[(y+1)%3]+1,(*c)[3]=err[(y+2)%3]+1;
        for(int x=0;x<cols;x++){
            cell(gp,w,x*n,y*n,n,v,1);
            int l=v[0],u=v[1]-128,r=v[2]-128,p[3];
            p[0]=clip8(l+((359*r+128)>>8));
            p[1]=clip8(l-((88*u+183*r+128)>>8));
            p[2]=clip8(l+((454*u+128)>>8));
            if(mode==1){
                int o=hm_bayer8(x,y)-32;
                for(int k=0;k<3;k++)p[k]=clip8(p[k]+o);
            }else for(int k=0;k<3;k++)p[k]+=(a[x][k]+8)>>4;
            int i=hm_nearest(pal,count,clip8(p[0]),clip8(p[1]),clip8(p[2]));
            if(mode>1)for(int k=0;k<3;k++){
                /* 75 % strength */
                int e=(p[k]-pal[3*i+k])*12;
                if(mode==2){
                    a[x+1][k]+=e/2;b[x-1][k]+=e/4;b[x][k]+=e/4;
                }else{
                    e/=8;
                    a[x+1][k]+=e;a[x+2][k]+=e;
                    b[x-1][k]+=e;b[x][k]+=e;b[x+1][k]+=e;c[x][k]+=e;
                }
            }
            paint(gp,w,x*n,y*n,n,tone[i]);
        }
        for(int x=-1;x<243;x++)for(int k=0;k<3;k++)a[x][k]=0;
    }
    return 1;
}
