/* Original Empire fixture only. Emit fixed-width big-endian snapshots. */
#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>

uint32_t empire_ppu_fixture_version(void);
uint32_t empire_memory_size(void);
uintptr_t empire_memory_ptr(void);
void empire_reset(void);
void empire_ppu_reset(void);
uint32_t empire_ppu_set_control(uint32_t,uint64_t);
uint32_t empire_ppu_step(uint32_t,uint32_t,uint32_t,uint32_t,int32_t);
uint64_t empire_ppu_get_gpr(uint32_t);
uint64_t empire_ppu_get_control(uint32_t);

static void word(uint64_t x) {
    for (int shift=56; shift>=0; shift-=8) putchar((int)((x>>shift)&255));
}

int main(void) {
    if (empire_ppu_fixture_version()!=1 || empire_memory_size()!=65536) return 2;
    empire_reset();
    empire_ppu_reset();
    if (!empire_ppu_set_control(0,0x100)) return 2;
    uint32_t op,d,a,b;
    int32_t imm;
    int n;
    while ((n=scanf("%" SCNu32 " %" SCNu32 " %" SCNu32 " %" SCNu32 " %" SCNd32,
                    &op,&d,&a,&b,&imm))==5) {
        word(empire_ppu_step(op,d,a,b,imm));
        for (unsigned i=0;i<32;i++) word(empire_ppu_get_gpr(i));
        for (unsigned i=0;i<5;i++) word(empire_ppu_get_control(i));
        if (fwrite((const void*)empire_memory_ptr(),1,65536,stdout)!=65536) return 3;
    }
    return n==EOF && !ferror(stdin) && !ferror(stdout) && fflush(stdout)==0 ? 0 : 4;
}
