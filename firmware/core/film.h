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
int hm_apply(u8 *gp, int w, int h, const Look *look);
int hm_raw(const u8 *raw, u8 *gp, int width, Scratch *scratch);
int hm_scratch(void);
void hm_from_rgba(const u8 *rgba,u8 *gp,int w,int h);
void hm_to_rgba(const u8 *gp,u8 *rgba,int w,int h);
#endif
