#include "runtime/ppu/ppu_context.h"
#ifdef __EMSCRIPTEN__
__attribute__((import_module("env"),import_name("write32")))
extern void vm_write32(uint64_t p,uint32_t v);
__attribute__((import_module("env"),import_name("read32")))
extern uint32_t vm_read32(uint64_t p);
#else
#include <stdio.h>
static uint32_t words[96];
static uint32_t vm_read32(uint64_t p) {
    if(p<0x90010 || p>=0x90190 || p%4) __builtin_trap();
    return words[(p-0x90010)/4];
}
static void vm_write32(uint64_t p,uint32_t v) {
    if(p<0x90010 || p>=0x90190 || p%4) __builtin_trap();
    words[(p-0x90010)/4]=v;
}
#endif
#ifdef PARALLEL_PPU
__attribute__((import_module("env"),import_name("geometry")))
#endif
extern uint32_t geometry_job(uint32_t,const uint32_t *,uint32_t *);
// Lifter hook for the private geometry request only, not a PS3 syscall.
static void lv2_syscall(ppu_context *ctx) {
    uint32_t p=ctx->gpr[2],id=vm_read32(p+160),in[26],out[24];
    if(ctx->gpr[11]!=1 || !id || vm_read32(p+164)!=vm_read32(p+168)) __builtin_trap();
    for(unsigned i=0;i<24;i++)in[i]=vm_read32(p+i*4);
    in[24]=vm_read32(p+128);
    in[25]=vm_read32(p+132);
    if(geometry_job(id,in,out)!=id) __builtin_trap();
    for(unsigned i=0;i<24;i++)vm_write32(p+176+4*i,out[i]);
    vm_write32(p+164,id);
}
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
    if((uint32_t)c.gpr[8]!=c.gpr[9] || c.gpr[10]!=vm_read32(toc+176)) __builtin_trap();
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
    for(unsigned i=0;i<24;i++)
        if(words[44+i]!=words[i]*100000u+(i%3==2 ? 0 : words[32+i%3]))return 3;
    if(words[42]!=2 || geometry_job(2,NULL,NULL) || geometry_job(1,NULL,NULL))return 4;
    const uint32_t fifo[]={0x81d90,0,0xf1,0x41808,5,0x41814,0x23000000,0x41808,0};
    for(unsigned i=0;i<9;i++)if(words[68+i]!=fifo[i])return 5;
    puts("GCC: 8 vertices, 2 jobs, stale and duplicate rejected");
}
#endif
