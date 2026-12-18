/* Project Empire: original synthetic ABI v1 + memory extension v1.
 * A flat test arena, not the PS3 memory map or a CPU implementation. */
#include <stdint.h>
#define SIZE (64u * 1024u)
static uint8_t guest[SIZE];

uint32_t empire_abi_version(void) { return 1u; }
uint32_t empire_memory_api_version(void) { return 1u; }
uint32_t empire_memory_size(void) { return SIZE; }
uintptr_t empire_memory_ptr(void) { return (uintptr_t)guest; }

/* width in bytes; aligned=1 requests natural alignment, 0 permits unaligned.
 * Reject invalid inputs before any access. No offset+width overflow. */
uint32_t empire_mem_access_ok(uint32_t offset, uint32_t width, uint32_t aligned) {
    if ((width != 1u && width != 2u && width != 4u && width != 8u) || aligned > 1u) return 0;
    if (offset > SIZE - width) return 0;
    return !aligned || offset % width == 0u;
}
uint32_t empire_range_ok(uint32_t offset) { return empire_mem_access_ok(offset,4u,0u); }
void empire_reset(void) { for (uint32_t i=0;i<SIZE;i++) guest[i]=0; }

/* Zero on invalid read; callers must check access_ok to distinguish a fault. */
uint64_t empire_mem_read(uint32_t offset, uint32_t width, uint32_t aligned) {
    if (!empire_mem_access_ok(offset,width,aligned)) return 0;
    uint64_t result=0;
    for (uint32_t i=0;i<width;i++) result=(result<<8)|guest[offset+i];
    return result;
}
/* Reject oversized values instead of silently truncating. Failed writes are atomic
 * with respect to validation only; this is NOT a thread-safe/atomic guest memory. */
uint32_t empire_mem_write(uint32_t offset, uint32_t width, uint32_t aligned, uint64_t value) {
    if (!empire_mem_access_ok(offset,width,aligned)) return 0;
    if (width < 8u && (value >> (width * 8u)) != 0u) return 0;
    for (uint32_t i=0;i<width;i++) guest[offset+i]=(uint8_t)(value >> (8u*(width-1u-i)));
    return 1;
}
uint32_t empire_write_be32(uint32_t offset, uint32_t value) {
    return empire_mem_write(offset,4u,0u,value);
}
uint32_t empire_read_be32(uint32_t offset) {
    return (uint32_t)empire_mem_read(offset,4u,0u);
}
uint32_t empire_self_test(void) {
    empire_reset();
    uint32_t ok=empire_write_be32(0,0x12345678u) &&
        empire_read_be32(0)==0x12345678u && guest[0]==0x12 && guest[3]==0x78 &&
        empire_write_be32(SIZE-4u,0xffffffffu) && empire_read_be32(SIZE-4u)==0xffffffffu &&
        !empire_write_be32(SIZE-3u,1) && !empire_range_ok(0xffffffffu) &&
        empire_mem_write(8,8,1,UINT64_C(0xfedcba9876543210)) &&
        empire_mem_read(8,8,1)==UINT64_C(0xfedcba9876543210) &&
        !empire_mem_write(9,8,1,1) && !empire_mem_write(0,1,0,256);
    empire_reset(); return ok;
}
