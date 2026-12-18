/* Minimal declaration for the isolated clang --target=wasm32 probe only.
 * Do not use as a libc replacement for the runtime. */
#ifndef EMPIRE_PROBE_STRING_H
#define EMPIRE_PROBE_STRING_H
#include <stddef.h>
void *memcpy(void *restrict dest, const void *restrict src, size_t n);
#endif
