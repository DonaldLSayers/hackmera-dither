#ifndef HM_FILM_H
#define HM_FILM_H
#include <stdint.h>
typedef uint8_t u8;
typedef uint16_t u16;
typedef unsigned int u32;
typedef struct {
    int8_t brightness, contrast, shadows, highlights, fade;
    int8_t saturation, warmth, tint, cool, amber;
    int8_t grain, size, vignette, red, green, blue;
} Look;
typedef struct {
    u16 rows[4][1280];
    u8 triple[2880];
    u8 prev[2880];
    u8 lut[3][1024];
} Scratch;
typedef struct {
    int8_t exposure,black,white,mid,toe,shoulder,vibrance,sharp,clarity,denoise;
    int8_t shadow_hue,shadow_tone,light_hue,light_tone,balance,texture;
    int8_t mix[8][3];
} Extra;
_Static_assert(sizeof(Extra)==40,"extended adjustments");
/* Working rows for one processing step at a time. The steps never overlap,
 * so they share this instead of each keeping a buffer in the 64 KB module. */
typedef union {
    int16_t columns[960];
    u8 lines[3][960];
    u16 inv[512];
    u16 hist[256];
    int16_t err[3][244][3];
} Shared;
extern Shared hm_shared;
u32 hm_seed(const u8*,int,int);
int hm_seeded(u8*,int,int,const Look*,u32);
int hm_grade(u8*,int,int,const Look*,const Extra*);
int hm_retro(u8*,int,int,const Look*);
int hm_retro_mode(int grain);
const u8 *hm_palette(int grain,int *count);
int hm_nearest(const u8*,int,int,int,int);
int hm_bayer8(int,int);
int hm_gb_exposure(const u16 *hist);
int hm_gb_dim(int step);
int hm_gb_edge(int p,int around);
void hm_gb_curve(u8 *lut,int step);
void hm_gb_matrix(u8 *matrix,int dim);
int hm_cell(int w,int size);
int hm_apply(u8 *gp, int w, int h, const Look *look);
int hm_raw(const u8 *raw, u8 *gp, int width, Scratch *scratch);
int hm_scratch(void);
void hm_from_rgba(const u8 *rgba,u8 *gp,int w,int h);
void hm_to_rgba(const u8 *gp,u8 *rgba,int w,int h);
#endif
