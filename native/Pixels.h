#include <stdint.h>
void rush_plane(uint8_t *out, long stride, const uint8_t *src, long step,
                int width, int height, int black, int gain);
void rush_title(uint8_t *y, long stepY, uint8_t *uv, long stepUV, const uint8_t *rgba,
                int width, int height, int left, int top, int gain);
