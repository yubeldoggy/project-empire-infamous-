// Single-page adapter for the fixed translated program. No arbitrary guest inputs.
#include "runtime/syscalls/sys_memory.h"
#include <stdio.h>
#include <string.h>
#define BASE 0x10010000u
#define PAGE 65536u
#define CHECK(x) do { if(!(x)) __builtin_trap(); } while(0)
static uint32_t output, result;
static unsigned char page[PAGE];
uint32_t ppu_hle_inject_base=0x30000000;
static uint64_t reserved(uint64_t start,uint64_t end) {
    (void)end;
    return start<BASE ? BASE : start;
}
static void *backing(uint32_t p) {
    if(p==0x20030) return &output;
    CHECK(p==BASE);
    return page;
}
static int commit_page(uint32_t p,uint32_t size) {
    return p==BASE && size==PAGE ? CELL_OK : CELL_ENOMEM;
}
#define vm_to_host backing
#define vm_commit commit_page
#define fprintf(...) ((void)0)
#include "runtime/syscalls/allocator.inc"
#undef fprintf
#ifdef __EMSCRIPTEN__
__attribute__((import_module("env"),import_name("event32")))
extern uint32_t event32(uint32_t op,uint32_t p,uint32_t value);
#else
static uint32_t event32(uint32_t op,uint32_t p,uint32_t value) {
    if(op==2) return value;
    (void)p;
    return 0;
}
#endif
static lv2_syscall_table table;
static uint32_t load_word(uint64_t p) {
    uint32_t v;
    if(p==0x20030) v=output;
    else {
        CHECK(p==BASE && s_total_allocated==PAGE);
        memcpy(&v,page,4);
    }
    v=__builtin_bswap32(v);
    CHECK(event32(2,p,v)==v);
    return v;
}
static void store_word(uint64_t p,uint32_t v) {
    if(p==0x20034) result=v;
    else {
        CHECK(p==BASE && s_total_allocated==PAGE);
        uint32_t be=__builtin_bswap32(v);
        memcpy(page,&be,4);
    }
    event32(1,p,v);
}
static void lv2_syscall(ppu_context *ctx) {
    uint64_t id=ctx->gpr[11];
    CHECK(id==SYS_MEMORY_ALLOCATE || id==SYS_MEMORY_FREE);
    lv2_syscall_dispatch(&table,ctx);
    CHECK(ctx->gpr[3]==CELL_OK);
    if(id==SYS_MEMORY_ALLOCATE) {
        CHECK(__builtin_bswap32(output)==BASE && s_total_allocated==PAGE);
        event32(0,BASE,PAGE);
        event32(1,0x20030,BASE);
        CHECK(load_word(BASE)==0);
    } else {
        CHECK(!s_total_allocated);
        event32(3,BASE,PAGE);
    }
}
#define vm_read32 load_word
#define vm_write32 store_word
#define DRAIN_TRAMPOLINE(ctx) ((void)0)
static void func_00010040(ppu_context *ctx) {
#include "10040.inc"
}
static void entry(ppu_context *ctx) {
#include "10000.inc"
}
uint32_t code_byte(uint32_t i) {
    static const unsigned char code[]={
#include "bytes.inc"
    };
    return i<sizeof code ? code[i] : 256;
}
uint32_t run_demo(uint32_t toc,uint32_t tls) {
    CHECK(toc==0x20010 && tls==0x10f00000 && !s_total_allocated);
    sys_memory_set_image_query(reserved);
    lv2_syscall_register(&table,SYS_MEMORY_ALLOCATE,sys_memory_allocate);
    lv2_syscall_register(&table,SYS_MEMORY_FREE,sys_memory_free);
    ppu_context c;
    ppu_context_init(&c);
    c.gpr[11]=SYS_MEMORY_ALLOCATE;
    c.gpr[3]=0;
    lv2_syscall_dispatch(&table,&c);
    CHECK((uint32_t)c.gpr[3]==CELL_EINVAL && !s_total_allocated);
    c.gpr[3]=2*PAGE;
    lv2_syscall_dispatch(&table,&c);
    CHECK((uint32_t)c.gpr[3]==CELL_ENOMEM && !s_total_allocated);
    c.gpr[2]=toc;
    c.gpr[13]=tls;
    c.lr=0x11040;
    result=0;
    entry(&c);
    CHECK(c.lr==0x11040 && c.gpr[2]==toc && c.gpr[13]==tls && c.gpr[8]==42 && result==42);
    c.gpr[3]=BASE;
    c.gpr[11]=SYS_MEMORY_FREE;
    lv2_syscall_dispatch(&table,&c);
    CHECK((uint32_t)c.gpr[3]==CELL_EINVAL && !s_total_allocated);
    return result;
}
#ifndef __EMSCRIPTEN__
int main(void) {
    for(int i=0;i<2;i++) CHECK(run_demo(0x20010,0x10f00000)==42);
    puts("GCC: 2 x 42");
}
#endif
