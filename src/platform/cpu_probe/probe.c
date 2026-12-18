/* Isolated probe. Upstream headers are read from the local reference tree. */
#include "runtime/ppu/ppu_ops.h"
#include "runtime/spu/spu_helpers.h"
#ifdef EMPIRE_FREESTANDING
void *memcpy(void *d, const void *s, size_t n) {
    volatile unsigned char *p=d; const volatile unsigned char *q=s;
    for(size_t i=0;i<n;i++) p[i]=q[i]; return d;
}
void *memset(void *d, int v, size_t n) {
    volatile unsigned char *p=d; for(size_t i=0;i<n;i++) p[i]=(unsigned char)v; return d;
}
#endif
uint64_t empire_ppu(unsigned op, uint64_t a, uint64_t b) {
    ppu_context c; ppu_context_init(&c); c.gpr[1]=a; c.gpr[2]=b;
    switch(op) {
    case 0: PPU_ADD(&c,3,1,2); return c.gpr[3];
    case 1: PPU_SUBF(&c,3,1,2); return c.gpr[3];
    case 2: PPU_XOR(&c,3,1,2); return c.gpr[3];
    case 3: PPU_ADDC(&c,3,1,2); return ppu_xer_get_ca(&c);
    case 4: ppu_cr_set_s64(&c,3,(int64_t)a,(int64_t)b); return c.cr;
    case 5: ppu_cr_set_u64(&c,7,a,b); return c.cr;
    case 6: ppu_xer_set_ov(&c,1); ppu_xer_set_ov(&c,0); ppu_cr_set_s64(&c,0,(int64_t)a,(int64_t)b); return c.cr;
    case 7: PPU_ADDI(&c,3,0,0xffff); return c.gpr[3];
    case 8: PPU_AND(&c,3,1,2); return c.gpr[3];
    default: __builtin_trap();
    }
}
/* Return one lane at a time: no host struct layout or pointer crosses ABI. */
uint32_t empire_spu(unsigned op, unsigned lane, uint32_t a, uint32_t b) {
    if(lane>=4) __builtin_trap();
    u128 x,y,r;
    for(unsigned i=0;i<4;i++){x._u32[i]=a+i*0x1020304u; y._u32[i]=b+i*7u;}
    switch(op){
    case 0:r=spu_a(x,y);break;
    case 1:r=spu_sf(x,y);break;
    case 2:r=spu_xor(x,y);break;
    case 3:r=spu_ceq(x,y);break;
    case 4:r=spu_cg(x,y);break;
    case 5:r=spu_clz(x);break;
    case 6:r=spu_shl(x,y);break;
    case 7:r=spu_rot(x,y);break;
    case 8:r=spu_rotqbyi(x,b&15u);break;
    case 9:r=spu_and(x,y);break;
    default:__builtin_trap();
    }
    return r._u32[lane];
}
