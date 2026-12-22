#include "runtime/ppu/ppu_context.h"
#ifdef __EMSCRIPTEN__
__attribute__((import_module("env"),import_name("write32")))
extern void vm_write32(uint64_t p,uint32_t value);
#else
#include <stdio.h>
static uint32_t packet[18];
static void vm_write32(uint64_t p,uint32_t value) {
    if(p<0x90010 || p>0x90054 || p%4) __builtin_trap();
    packet[(p-0x90010)/4]=value;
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
uint32_t triangle(uint32_t toc,uint32_t tls,uint32_t stack,uint32_t offset) {
    if(toc!=0x90010 || offset>120) __builtin_trap();
    ppu_context c;
    ppu_context_init(&c);
    c.gpr[1]=stack; c.gpr[2]=toc; c.gpr[3]=offset; c.gpr[13]=tls; c.lr=0x11040;
    draw(&c);
    if(c.gpr[1]!=stack || c.gpr[2]!=toc || c.gpr[13]!=tls || c.lr!=0x11040) __builtin_trap();
    return toc;
}
#ifndef __EMSCRIPTEN__
int main(void) {
    for(int d=0;d<=120;d+=120) {
        triangle(0x90010,0x10f00000,0x3000ff80,d);
        int expected[]={3,d-180,-95,d+60,-95,d-60,115,d+24,d+128};
        for(int i=0;i<9;i++) if(packet[i]!=(uint32_t)expected[i]) return 1;
        const uint32_t fifo[]={0x81d90,0xff0c1728,0xf1,0x41808,5,0x41814,0x02000000,0x41808,0};
        for(int i=0;i<9;i++) if(packet[9+i]!=fifo[i]) return 2;
    }
    puts("GCC: 2 x 18 words OK");
}
#endif
