#include "Pixels.h"
#include <string.h>

// NV12 studio range. Integer rounding is deterministic across ARM and Intel.
void rush_plane(uint8_t *restrict out, long stride, const uint8_t *restrict src, long step,
                int width, int height, int black, int gain) {
    if (gain == 256 && stride == width && step == width) {
        memcpy(out, src, (size_t)height * width);
        return;
    }
    for (int j = 0; j < height; j++, out += stride, src += step) {
        if (gain == 256) memcpy(out, src, width);
        else for (int i = 0; i < width; i++)
            out[i] = ((src[i] * gain + black * (256 - gain)) + 128) >> 8;
    }
}

// The tile is cropped to even coordinates and contains unpremultiplied sRGB.
// Mix luma per pixel and average premultiplied chroma over each 2x2 block.
void rush_title(uint8_t *y, long stepY, uint8_t *uv, long stepUV, const uint8_t *rgba,
                int width, int height, int left, int top, int gain) {
    y += top * stepY + left;
    uv += (top / 2) * stepUV + left;
    for (int j = 0; j < height; j += 2) {
        for (int x = 0; x < width; x += 2) {
            int alpha = 0, cb = 0, cr = 0;
            for (int k = 0; k < 4; k++) {
                int px = x + (k & 1), py = j + (k >> 1);
                const uint8_t *c = rgba + (py * width + px) * 4;
                if (!c[3]) continue;
                const int a = (c[3] * gain + 127) / 255;
                const int luma = 16 + ((47*c[0] + 157*c[1] + 16*c[2] + 128) >> 8);
                uint8_t *l = y + py * stepY + px;
                *l = (*l * (256 - a) + a * luma + 128) >> 8;
                cb += a * ((-26*c[0] - 87*c[1] + 113*c[2] + 128) >> 8);
                cr += a * ((112*c[0] - 102*c[1] - 10*c[2] + 128) >> 8);
                alpha += a;
            }
            if (!alpha) continue;
            uint8_t *ch = uv + j/2 * stepUV + x;
            ch[0] = (ch[0] * (1024 - alpha) + cb + 128*alpha + 512) >> 10;
            ch[1] = (ch[1] * (1024 - alpha) + cr + 128*alpha + 512) >> 10;
        }
    }
}
