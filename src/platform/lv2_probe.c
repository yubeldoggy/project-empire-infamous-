// PE-031. Only the registered frequency query and an out-of-range number.
#include "runtime/syscalls/sys_timer.h"
#include "frequency.inc"
static lv2_syscall_table table;
static void lv2_syscall(ppu_context *ctx) {
    lv2_syscall_dispatch(&table,ctx);
}
static void translated(ppu_context *ctx) {
#include "sc.inc"
}
int64_t probe(uint32_t invalid) {
    ppu_context c;
    ppu_context_init(&c);
    lv2_syscall_register(&table,SYS_TIME_GET_TIMEBASE_FREQUENCY,sys_time_get_timebase_frequency);
    c.gpr[11]=invalid ? LV2_SYSCALL_MAX : SYS_TIME_GET_TIMEBASE_FREQUENCY;
    c.gpr[2]=0x20010;
    c.gpr[13]=0x10f00000;
    c.lr=0x11040;
    translated(&c);
    if(c.gpr[2]!=0x20010 || c.gpr[13]!=0x10f00000 || c.lr!=0x11040 ||
       c.gpr[11]!=(invalid ? LV2_SYSCALL_MAX : 147)) __builtin_trap();
    return (int64_t)c.gpr[3];
}
#ifndef __EMSCRIPTEN__
#include <stdio.h>
#include <inttypes.h>
int main(void) {
    for(unsigned i=0;i<3;i++) printf("%" PRId64 "\n",probe(i%2));
    return ferror(stdout);
}
#endif
