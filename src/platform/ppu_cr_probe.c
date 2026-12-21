/* Empire PE-004 bridge. The actual comparison comes from the pinned header. */
#include "runtime/ppu/ppu_context.h"

uint32_t empire_compare(uint32_t cr, uint32_t xer, uint32_t field,
                        int64_t left, int64_t right) {
    if (field >= 8) return cr;
    ppu_context context = {0};
    context.cr = cr;
    context.xer = xer;
    ppu_cr_set_s64(&context, (int)field, left, right);
    return context.cr;
}

#ifndef __EMSCRIPTEN__
#include <inttypes.h>
#include <stdio.h>
int main(void) {
    uint32_t cr, xer, field;
    int64_t left, right;
    int n;
    while ((n = scanf("%" SCNu32 " %" SCNu32 " %" SCNu32 " %" SCNd64 " %" SCNd64,
                      &cr, &xer, &field, &left, &right)) == 5) {
        printf("%" PRIu32 "\n", empire_compare(cr, xer, field, left, right));
    }
    return n != EOF || ferror(stdin) || fflush(stdout) != 0;
}
#endif
