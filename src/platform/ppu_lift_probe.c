/* PE-004: single-threaded adapter for the pinned generator and smoke callback. */
#include <stdatomic.h>
#include "runtime/ppu/ppu_context.h"

enum { BASE = 0x20000, SIZE = 0x3000, WORDS = 40 };
static uint8_t arena[SIZE];
static ppu_context cpu;
static uint64_t snapshot[WORDS];
static atomic_uint g_vblank_calls;
static unsigned long g_vblank_host_tid;
static uint32_t g_vblank_last_count;
static unsigned long GetCurrentThreadId(void) { return 7; } /* synthetic host */
#include "callback.inc"

static int valid(uint64_t address) {
    return address >= BASE && address <= BASE+SIZE-4 && !(address & 3);
}

static uint32_t vm_read32(uint64_t address) {
    if (!valid(address)) __builtin_trap();
    const uint8_t *p = arena + (address-BASE);
    return (uint32_t)p[0]<<24 | (uint32_t)p[1]<<16 | (uint32_t)p[2]<<8 | p[3];
}

static void vm_write32(uint64_t address, uint32_t value) {
    if (!valid(address)) __builtin_trap();
    uint8_t *p = arena + (address-BASE);
    for (unsigned i=0; i<4; ++i) p[i]=(uint8_t)(value >> (24-8*i));
}

static void lifted(ppu_context *ctx) {
#include "lifted.inc"
}

uintptr_t probe_memory(void) { return (uintptr_t)arena; }
uintptr_t probe_state(void) {
    for (int i=0;i<32;i++) snapshot[i]=cpu.gpr[i];
    snapshot[32]=cpu.cia; snapshot[33]=cpu.lr; snapshot[34]=cpu.ctr;
    snapshot[35]=cpu.cr; snapshot[36]=cpu.xer;
    snapshot[37]=g_vblank_last_count; snapshot[38]=g_vblank_host_tid;
    snapshot[39]=atomic_load(&g_vblank_calls);
    return (uintptr_t)snapshot;
}

void probe_reset(uint64_t source, uint64_t target) {
    ppu_context_init(&cpu);
    memset(arena,0xA5,sizeof arena);
    cpu.gpr[4]=source; cpu.gpr[5]=target;
    cpu.cia=0x11000; cpu.lr=0x11040; cpu.ctr=19;
    cpu.cr=0x12345678; cpu.xer=0x80000000;
    g_vblank_last_count=0; g_vblank_host_tid=0;
    atomic_store(&g_vblank_calls,0);
}

int probe_run(void) {
    /* Validate the entire fixed load/store sequence before mutating any register. */
    if (!valid(cpu.gpr[4]) || !valid(cpu.gpr[5])) return 1;
    lifted(&cpu);
    func_00010800(&cpu);
    return 0;
}

#ifndef __EMSCRIPTEN__
#include <stdio.h>
#include <inttypes.h>
int main(void) {
    uint64_t src,dst;
    uint32_t value;
    int n;
    while ((n=scanf("%" SCNu64 " %" SCNu64 " %" SCNu32, &src,&dst,&value))==3) {
        probe_reset(src,dst);
        if (valid(src)) vm_write32(src,value);
        putchar(probe_run());
        probe_state();
        if (fwrite(snapshot,1,sizeof snapshot,stdout)!=sizeof snapshot ||
            fwrite(arena,1,SIZE,stdout)!=SIZE) return 2;
    }
    return n!=EOF || ferror(stdin) || fflush(stdout)!=0;
}
#endif
