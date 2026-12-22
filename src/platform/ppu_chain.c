/* PE-015. Direct, synchronous calls only. No deferred trampoline targets. */
#include "runtime/ppu/ppu_context.h"
static ppu_context cpu;
static const uint8_t code[] = {
#include "code.inc"
};
uint32_t chain_byte(uint32_t offset) {
    return offset < sizeof code ? code[offset] : 256;
}

void chain_init(uint32_t toc, uint32_t tls) {
    ppu_context_init(&cpu);
    cpu.gpr[2]=toc;
    cpu.gpr[13]=tls;
    cpu.lr=0x11040;
}
uint64_t chain_reg(uint32_t index) {
    return index<32 ? cpu.gpr[index] : cpu.lr;
}

uint32_t chain_call(uint32_t pc);
#ifdef __EMSCRIPTEN__
#define HOST(name) __attribute__((import_module("env"),import_name(name)))
HOST("read32") extern uint32_t vm_read32(uint64_t address);
HOST("write32") extern void vm_write32(uint64_t address,uint32_t value);
HOST("dispatch") extern void dispatch(uint32_t pc);
#else
#include <stdio.h>
#include <inttypes.h>
static uint32_t input,tls_word,output;
static uint32_t vm_read32(uint64_t address) {
    if(address==0x20010) return input;
    if(address==0x10f00000) return tls_word;
    __builtin_trap();
}
static void vm_write32(uint64_t address,uint32_t value) {
    if(address!=0x20014) __builtin_trap();
    output=value;
}
static void dispatch(uint32_t pc) { chain_call(pc); }
#endif

#define DRAIN_TRAMPOLINE(ctx) ((void)0)
static void func_00010020(ppu_context *ctx) { (void)ctx; dispatch(0x10020); }
static void func_00010040(ppu_context *ctx) { (void)ctx; dispatch(0x10040); }
static void entry(ppu_context *ctx) {
#include "10000.inc"
}
static void middle(ppu_context *ctx) {
#include "10020.inc"
}
static void leaf(ppu_context *ctx) {
#include "10040.inc"
}
uint32_t chain_call(uint32_t pc) {
    switch(pc) {
        case 0x10000: entry(&cpu); break;
        case 0x10020: middle(&cpu); break;
        case 0x10040: leaf(&cpu); break;
        default: __builtin_trap();
    }
    return (uint32_t)cpu.gpr[3];
}

#ifndef __EMSCRIPTEN__
int main(void) {
    const uint32_t cases[][2]={{41,1},{0,0},{0xffffffffu,1},{0x80000000u,0xffffffffu}};
    putchar('[');
    for(unsigned i=0;i<4;i++) {
        chain_init(0x20010,0x10f00000);
        input=cases[i][0]; tls_word=cases[i][1]; output=0;
        chain_call(0x10000);
        printf("%s[%" PRIu32 ",%" PRIu32 ",%" PRIu32, i?",":"",input,tls_word,output);
        for(unsigned r=0;r<=32;r++) printf(",%" PRIu64,chain_reg(r));
        putchar(']');
    }
    puts("]");
    return ferror(stdout);
}
#endif
