#include "runtime/ppu/ppu_context.h"
#ifdef __EMSCRIPTEN__
__attribute__((import_module("env"),import_name("write32")))
extern void vm_write32(uint64_t p,uint32_t v);
__attribute__((import_module("env"),import_name("read32")))
extern uint32_t vm_read32(uint64_t p);
#else
#include <stdio.h>
static uint32_t words[64];
static uint32_t vm_read32(uint64_t p) {
    if(p<0x90010 || p>=0x90110 || p%4) __builtin_trap();
    return words[(p-0x90010)/4];
}
static void vm_write32(uint64_t p,uint32_t v) {
    if(p<0x90010 || p>=0x90110 || p%4) __builtin_trap();
    words[(p-0x90010)/4]=v;
}
#endif
static void draw(ppu_context *ctx) {
#include "draw.inc"
}
uint32_t code_byte(uint32_t i) {
    static const unsigned char code[]={
#include "bytes.inc"
    };
    return i<sizeof code ? code[i] : 256;
}
uint32_t cube(uint32_t toc,uint32_t tls,uint32_t stack) {
    if(toc!=0x90010) __builtin_trap();
    ppu_context c;
    ppu_context_init(&c);
    c.gpr[1]=stack; c.gpr[2]=toc; c.gpr[13]=tls; c.lr=0x11040;
    draw(&c);
    if(c.gpr[1]!=stack || c.gpr[2]!=toc || c.gpr[13]!=tls || c.lr!=0x11040) __builtin_trap();
    return toc;
}
#ifndef __EMSCRIPTEN__
int main(void) {
    for(unsigned i=0;i<6;i++)words[24+i]=i-3;
    cube(0x90010,0x10f00000,0x3000ff80);
    cube(0x90010,0x10f00000,0x3000ff80);
    for(unsigned i=0;i<6;i++)if(words[32+i]!=2*(i-3))return 2;
    for(unsigned i=0;i<24;i++)
        if(words[i]!=((i/3 & (1u<<(i%3))) ? 1u : UINT32_MAX))return 1;
    puts("GCC: 8 vertices OK");
}
#endif
