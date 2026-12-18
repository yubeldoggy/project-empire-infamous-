/* Single-thread probe of the upstream generated header. Not a PS3 runtime. */
#define PPU_NO_INLINE_LOADS 1
#include "ppu_recomp.h"
#include <stddef.h>

_Alignas(16) static uint8_t ram[0x10040];
uint8_t *vm_base = ram;
uint32_t ppu_vm_size = sizeof ram;
uint32_t ppu_hle_inject_base = 0;
int vm_inline_ok = 1, vm_inline_st_ok = 1;
uint32_t g_barrier_sync_watch = 0, g_null_sweep_hi = 0;
const unsigned char *g_spu_coh_bits = 0;

/* No fake success on slow paths: these need the real runtime. */
#define FAIL_READ(N,T) T vm_read##N(uint64_t a) { (void)a; __builtin_trap(); }
#define FAIL_WRITE(N,T) void vm_write##N(uint64_t a,T v) { (void)a; (void)v; __builtin_trap(); }
FAIL_READ(8,uint8_t) FAIL_READ(16,uint16_t) FAIL_READ(32,uint32_t) FAIL_READ(64,uint64_t)
FAIL_WRITE(8,uint8_t) FAIL_WRITE(16,uint16_t) FAIL_WRITE(32,uint32_t) FAIL_WRITE(64,uint64_t)

#ifdef EMPIRE_FREESTANDING
void *memcpy(void *dest, const void *src, size_t n) {
    volatile unsigned char *d = dest;
    const volatile unsigned char *s = src;
    for (size_t i=0; i<n; ++i) d[i]=s[i];
    return dest;
}
#endif

/* A nonconstant seed from the caller makes the memory operations observable. */
uint64_t empire_upstream_probe(unsigned which, uint32_t seed) {
    const uint32_t a = 0x10000u;
    for (unsigned i=0; i<64; ++i) ram[a+i]=0;
    vm_inline_ok=vm_inline_st_ok=1;
    g_barrier_sync_watch=g_null_sweep_hi=0;
    g_spu_coh_bits=0;
    ppu_mm m=ppu_mm_take();
    uint64_t wide=((uint64_t)seed<<32)|((uint32_t)~seed);
    switch (which) {
    case 0: vm_write8_mm(&m,a,(uint8_t)seed); return vm_read8_mm(&m,a);
    case 1: vm_write16_mm(&m,a,(uint16_t)seed); return ((uint64_t)vm_read16_mm(&m,a)<<16)|((uint64_t)ram[a]<<8)|ram[a+1];
    case 2: vm_write32_mm(&m,a,seed); return ((uint64_t)vm_read32_mm(&m,a)<<32)|((uint32_t)ram[a]<<24)|((uint32_t)ram[a+1]<<16)|((uint32_t)ram[a+2]<<8)|ram[a+3];
    case 3: vm_write64_mm(&m,a,wide); return vm_read64_mm(&m,a);
    case 4: vm_write32_mm(&m,a+1,seed); return ((uint64_t)vm_read32_mm(&m,a+1)<<32)|((uint32_t)ram[a+1]<<24)|((uint32_t)ram[a+2]<<16)|((uint32_t)ram[a+3]<<8)|ram[a+4];
    case 5: vm_write64_mm(&m,a+3,wide); return vm_read64_mm(&m,a+3);
    case 6: return (uint64_t)vm_mm_ok(&m,a-1,1) | ((uint64_t)vm_mm_ok(&m,a+63,1)<<1) | ((uint64_t)vm_mm_ok(&m,a+63,2)<<2) | ((uint64_t)vm_mm_ok(&m,a+64,1)<<3);
    case 7: g_barrier_sync_watch=1; return (uint64_t)vm_mm_st_ok(&m,a,4);
    case 8: vm_write64_mm(&m,a,wide); return ((uint64_t)ram[a]<<56)|((uint64_t)ram[a+1]<<48)|((uint64_t)ram[a+2]<<40)|((uint64_t)ram[a+3]<<32)|((uint64_t)ram[a+4]<<24)|((uint64_t)ram[a+5]<<16)|((uint64_t)ram[a+6]<<8)|ram[a+7];
    case 9: return vm_read32_mm(&m,a-4); /* deliberately unsupported slow path */
    default: __builtin_trap();
    }
}
