// Bounded guest arena for the fixed translated program.
#include "runtime/syscalls/sys_memory.h"
#include <stdio.h>
#include <string.h>
#define BASE 0x10010000u
#define PAGE 65536u
#define CHECK(x) do { if(!(x)) __builtin_trap(); } while(0)
static uint32_t output, result;
#define LARGE (16u*PAGE)
static unsigned char arena[31*PAGE];
uint32_t ppu_hle_inject_base=0x30000000;
static uint64_t reserved(uint64_t start,uint64_t end) {
    (void)end;
    return start<BASE ? BASE : start;
}
static void *backing(uint32_t p) {
    if(p==0x20030) return &output;
    CHECK(p>=BASE && p-BASE<sizeof arena);
    return arena+(p-BASE);
}
static int commit_page(uint32_t p,uint32_t size) {
    return p>=BASE && p-BASE<sizeof arena && size<=sizeof arena-(p-BASE) ? CELL_OK : CELL_ENOMEM;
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
static uint32_t live_size(uint32_t address) {
    for(unsigned i=0;i<SYS_MEMORY_ALLOC_MAX;i++) {
        const sys_mem_alloc_info *a=&g_sys_mem_allocs[i];
        if(a->active && address>=a->addr && address-a->addr<=a->size-4)
            return a->size;
    }
    return 0;
}
static uint32_t load_word(uint64_t p) {
    CHECK(p<=UINT32_MAX && !(p%4));
    uint32_t v;
    if(p==0x20030) v=output;
    else {
        CHECK(live_size(p));
        memcpy(&v,backing(p),4);
    }
    v=__builtin_bswap32(v);
    CHECK(event32(2,p,v)==v);
    return v;
}
static void store_word(uint64_t p,uint32_t v) {
    CHECK(p<=UINT32_MAX && !(p%4));
    if(p==0x20034) result=v;
    else {
        CHECK(live_size(p));
        uint32_t be=__builtin_bswap32(v);
        memcpy(backing(p),&be,4);
    }
    event32(1,p,v);
}
static void lv2_syscall(ppu_context *ctx) {
    uint64_t id=ctx->gpr[11];
    CHECK(id==SYS_MEMORY_ALLOCATE || id==SYS_MEMORY_FREE);
    uint32_t addr=ctx->gpr[3], size=id==SYS_MEMORY_FREE ? live_size(addr) : 0;
    lv2_syscall_dispatch(&table,ctx);
    CHECK(ctx->gpr[3]==CELL_OK);
    if(id==SYS_MEMORY_ALLOCATE) {
        addr=__builtin_bswap32(output);
        size=live_size(addr);
        CHECK(size && addr%PAGE==0);
        event32(0,addr,size);
        event32(1,0x20030,addr);
        CHECK(load_word(addr)==0 && load_word(addr+size-4)==0);
    } else {
        CHECK(size && !live_size(addr));
        event32(3,addr,size);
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
uint32_t run_demo(uint32_t toc,uint32_t tls,uint32_t stack) {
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
    c.gpr[3]=2*LARGE;
    lv2_syscall_dispatch(&table,&c);
    CHECK((uint32_t)c.gpr[3]==CELL_ENOMEM && !s_total_allocated);
    c.gpr[5]=0x20030;
    c.gpr[4]=SYS_MEMORY_PAGE_SIZE_64K;
    c.gpr[3]=PAGE;
    lv2_syscall(&c);
    CHECK(load_word(0x20030)==BASE);
    store_word(BASE,77);
    c.gpr[3]=LARGE;
    c.gpr[4]=SYS_MEMORY_PAGE_SIZE_1M;
    lv2_syscall(&c);
    uint32_t large=load_word(0x20030);
    CHECK(large==0x10100000 && live_size(large)==LARGE && s_total_allocated==PAGE+LARGE);
    store_word(large+LARGE-4,99);
    CHECK(load_word(BASE)==77);
    c.gpr[11]=SYS_MEMORY_FREE;
    c.gpr[3]=BASE;
    lv2_syscall(&c);
    CHECK(load_word(large+LARGE-4)==99);
    c.gpr[1]=stack;
    c.gpr[2]=toc;
    c.gpr[13]=tls;
    c.lr=0x11040;
    result=0;
    entry(&c);
    CHECK(c.gpr[1]==0x3000ff80 && c.lr==0x11040 && c.gpr[2]==toc && c.gpr[13]==tls && c.gpr[8]==42 && result==42);
    CHECK(load_word(0x20030)==BASE && load_word(large+LARGE-4)==99);
    c.gpr[11]=SYS_MEMORY_FREE;
    c.gpr[3]=large;
    lv2_syscall(&c);
    c.gpr[3]=BASE;
    c.gpr[11]=SYS_MEMORY_FREE;
    lv2_syscall_dispatch(&table,&c);
    CHECK((uint32_t)c.gpr[3]==CELL_EINVAL && !s_total_allocated);
    return result;
}
#ifndef __EMSCRIPTEN__
int main(void) {
    for(int i=0;i<2;i++) CHECK(run_demo(0x20010,0x10f00000,0x3000ff80)==42);
    puts("GCC: 2 x 42");
}
#endif
