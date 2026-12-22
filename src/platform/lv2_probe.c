// PE-031. Isolated handlers from the pinned runtime, synthetic addresses only.
#include "runtime/syscalls/sys_timer.h"
#include <time.h>
static struct timespec sample;
static uint64_t results[3];
#ifdef BRIDGE
#define HOST(name) __attribute__((import_module("env"),import_name(name)))
HOST("store64") extern void store64(uint32_t p,uint64_t value);
HOST("store32") extern void vm_write32(uint64_t p,uint32_t value);
#else
static uint32_t frequency;
static void vm_write32(uint64_t p,uint32_t value) {
    if(p!=0x20048) __builtin_trap();
    frequency=value;
}
#endif
static int sample_clock(clockid_t id,struct timespec *ts) {
    if(id!=CLOCK_REALTIME) __builtin_trap();
    *ts=sample;
    return 0;
}
static void write_be64(uint32_t p,uint64_t v) {
    if(p<0x20030 || p>0x20040 || p%8) __builtin_trap();
#ifdef BRIDGE
    store64(p,v);
#endif
    results[(p-0x20030)/8]=v;
}
#define clock_gettime sample_clock
#define vm_write64 write_be64
#include "frequency.inc"
#undef vm_write64
#undef clock_gettime
_Static_assert(SYS_TIME_GET_CURRENT_TIME==145 && SYS_EVENT_FLAG_CANCEL!=145,"timer collision");
static lv2_syscall_table table;
static void lv2_syscall(ppu_context *ctx) {
    lv2_syscall_dispatch(&table,ctx);
}
static void translated(ppu_context *ctx) {
#include "sc.inc"
}
static void sequence(ppu_context *ctx) {
#include "sequence.inc"
}
uint32_t code_byte(uint32_t i) {
    static const unsigned char code[]={
#include "sequence_bytes.inc"
    };
    return i<sizeof code ? code[i] : 256;
}
int integrated(uint32_t toc,uint32_t tls,uint32_t tid,uint32_t sec,uint32_t ns) {
    if(toc!=0x20010 || tls!=0x10f00000 || ns>=1000000000) return -1;
    sample=(struct timespec){.tv_sec=sec,.tv_nsec=ns};
    lv2_syscall_register(&table,SYS_TIME_GET_CURRENT_TIME,sys_time_get_current_time);
    lv2_syscall_register(&table,SYS_TIME_GET_TIMEBASE_FREQUENCY,sys_time_get_timebase_frequency);
    ppu_context c;
    ppu_context_init(&c);
    c.gpr[2]=toc;
    c.gpr[13]=tls;
    c.thread_id=tid;
    c.lr=0x11040;
    c.gpr[3]=toc+48;
    sys_ppu_thread_get_id(&c);
    if(c.gpr[3]) return -2;
    c.gpr[6]=1;
    sequence(&c);
    if(c.gpr[2]!=toc || c.gpr[13]!=tls || c.lr!=0x11040 || c.gpr[6]!=0 ||
       c.gpr[11]!=147 || c.gpr[3]!=79800000) return -3;
    return (int)c.gpr[3];
}
uint64_t result_word(uint32_t i) {
    if(i>=3) __builtin_trap();
    return results[i];
}
int services(uint32_t seconds,uint32_t nanos,uint32_t tid) {
    if(nanos>=1000000000) return -1;
    sample=(struct timespec){.tv_sec=seconds,.tv_nsec=nanos};
    ppu_context c;
    ppu_context_init(&c);
    c.thread_id=tid;
    c.gpr[3]=0x20030;
    c.gpr[4]=0x20038;
    c.gpr[11]=SYS_TIME_GET_CURRENT_TIME;
    lv2_syscall_register(&table,SYS_TIME_GET_CURRENT_TIME,sys_time_get_current_time);
    translated(&c);
    if(c.gpr[3]) return -2;
    c.gpr[3]=0x20040;
    sys_ppu_thread_get_id(&c);
    return (int)c.gpr[3];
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
    if(integrated(0x20010,0x10f00000,7,1700000000,999999999)!=79800000 ||
       frequency!=79800000 || results[0]!=1700000000 || results[1]!=999999999 ||
       results[2]!=7) return 2;
    if(services(1700000000,999999999,7) || result_word(0)!=1700000000 ||
       result_word(1)!=999999999 || result_word(2)!=7 ||
       services(1,1000000000,8)!=-1 || services(0,0,0) ||
       result_word(0) || result_word(1) || result_word(2)!=0x7ffffffe) return 1;
    for(unsigned i=0;i<3;i++) printf("%" PRId64 "\n",probe(i%2));
    return ferror(stdout);
}
#endif
