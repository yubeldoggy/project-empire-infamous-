/* PE-015. One active CPU per instance, cooperative switches between calls. */
#include "runtime/ppu/ppu_context.h"
static ppu_context cpu;
static void (*g_trampoline_fn)(void *);
static uint32_t hops;
static struct {
    ppu_context cpu;
    void (*next)(void *);
    uint32_t hops;
} waiting;
static const uint8_t code[] = {
#include "code.inc"
};
uint32_t chain_byte(uint32_t offset) {
    return offset < sizeof code ? code[offset] : 256;
}

void chain_init(uint32_t toc, uint32_t tls) {
    ppu_context_init(&cpu);
    g_trampoline_fn=NULL;
    hops=0;
    cpu.gpr[2]=toc;
    cpu.gpr[13]=tls;
    cpu.lr=0x11040;
}
uint64_t chain_reg(uint32_t index) {
    return index<32 ? cpu.gpr[index] : index==33 ? cpu.ctr : index==34 ? hops : cpu.lr;
}
void chain_request(uint32_t id,uint32_t address,uint32_t value) {
    cpu.gpr[8]=id;
    cpu.gpr[3]=address;
    cpu.gpr[4]=value;
}

uint32_t chain_call(uint32_t pc);
#ifdef __EMSCRIPTEN__
#define HOST(name) __attribute__((import_module("env"),import_name(name)))
HOST("read32") extern uint32_t vm_read32(uint64_t address);
HOST("write32") extern void vm_write32(uint64_t address,uint32_t value);
HOST("dispatch") extern void dispatch(uint32_t pc);
HOST("service") extern uint32_t service(uint32_t id,uint32_t address,uint32_t value);
#else
#include <stdio.h>
#include <inttypes.h>
static uint32_t input,tls_word,output;
static uint32_t target,signal_pending;
static uint32_t service(uint32_t id,uint32_t address,uint32_t value) {
    switch(id) {
        case 1: return 1234;
        case 2: return address==0x20014 ? output : 0xfffffffeu;
        case 3:
            if(address!=0x20014) return 0xfffffffeu;
            output=value;
            return 0;
        case 4: return 7;
        case 5: signal_pending=1; return 0;
        case 6:
            if(!signal_pending) return 0xfffffffdu;
            signal_pending=0;
            return 0;
        default: return 0xffffffffu;
    }
}
static uint32_t vm_read32(uint64_t address) {
    if(address==0x20018) return target;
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

static void func_00010090(void *ctx) {
    if(ctx!=&cpu) __builtin_trap();
    dispatch(0x10090);
}
static void func_00010050(void *ctx) {
    if(ctx!=&cpu) __builtin_trap();
    dispatch(0x10050);
}
static void cycle(void *ctx) {
    (void)ctx;
    g_trampoline_fn=cycle;
}
static int drain(ppu_context *ctx, int testing_cycle) {
    while(g_trampoline_fn) {
        void (*next)(void *)=g_trampoline_fn;
        g_trampoline_fn=NULL;
        if(hops>=2) return 0;
        if(testing_cycle ? next!=cycle : next!=(hops ? func_00010090 : func_00010050))
            __builtin_trap();
        /* Private request 7 parks before the consuming service. The caller
           unwinds normally; its live link and pending fragment stay saved. */
        if(!testing_cycle && hops==1 && ctx->gpr[8]==7) {
            if(waiting.next) __builtin_trap();
            waiting.cpu=*ctx;
            waiting.next=next;
            waiting.hops=hops;
            ctx->gpr[3]=0xfffffffdu;
            return 1;
        }
        hops++;
        next(ctx);
    }
    return 1;
}
uint32_t chain_cycle(void) {
    if(waiting.next || g_trampoline_fn) return 0;
    hops=0;
    g_trampoline_fn=cycle;
    return !drain(&cpu,1) && hops==2 && !g_trampoline_fn;
}
#define DRAIN_TRAMPOLINE(ctx) do { if(!drain(ctx,0)) __builtin_trap(); } while(0)
static void epilogue(ppu_context *ctx) {
#include "10070.inc"
}
uint32_t chain_resume(uint32_t tls,uint32_t ready) {
    if(!waiting.next || waiting.cpu.gpr[13]!=tls || !ready) return 0xffffffffu;
    cpu=waiting.cpu;
    hops=waiting.hops;
    g_trampoline_fn=waiting.next;
    waiting.next=NULL;
    cpu.gpr[8]=6;
    DRAIN_TRAMPOLINE(&cpu);
    epilogue(&cpu);
    return (uint32_t)cpu.gpr[3];
}
static void ps3_indirect_call(ppu_context *ctx) {
    if(ctx->ctr>0xffffffffu || ctx->lr!=0x10070) __builtin_trap();
    dispatch((uint32_t)ctx->ctr);
}
/* Lifter hook for this synthetic image only. Private IDs in r8, no LV2 ABI. */
static void lv2_syscall(ppu_context *ctx) {
    ctx->gpr[3]=service(ctx->gpr[8],ctx->gpr[3],ctx->gpr[4]);
}
static void indirect(ppu_context *ctx) {
#include "10060.inc"
}
static void first(ppu_context *ctx) {
#include "10080.inc"
}
static void second(ppu_context *ctx) {
#include "100a0.inc"
}
static void fragment(ppu_context *ctx) {
#include "10090.inc"
}
static void bridge(ppu_context *ctx) {
#include "10050.inc"
}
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
        case 0x10050: bridge(&cpu); break;
        case 0x10060: indirect(&cpu); break;
        case 0x10080: first(&cpu); break;
        case 0x10090: fragment(&cpu); break;
        case 0x100a0: second(&cpu); break;
        default: __builtin_trap();
    }
    return (uint32_t)cpu.gpr[3];
}

#ifndef __EMSCRIPTEN__
int main(void) {
    const uint32_t cases[][2]={{41,1},{0,0},{0xffffffffu,1},{0x80000000u,0xffffffffu}};
    printf("{\"cases\":[");
    for(unsigned i=0;i<4;i++) {
        chain_init(0x20010,0x10f00000);
        input=cases[i][0]; tls_word=cases[i][1]; output=0;
        chain_call(0x10000);
        printf("%s[%" PRIu32 ",%" PRIu32 ",%" PRIu32, i?",":"",input,tls_word,output);
        for(unsigned r=0;r<=32;r++) printf(",%" PRIu64,chain_reg(r));
        putchar(']');
    }
    printf("],\"calls\":[");
    output=0;
    const uint32_t ids[]={1,4,3,2,6,5,6,6,99,3,2};
    for(unsigned i=0;i<sizeof ids/sizeof *ids;i++) {
        target=i%2 ? 0x100a0 : 0x10080;
        chain_init(0x20010,0x10f00000);
        chain_request(ids[i],i==9 ? 0x20015 : 0x20014,i==9 ? 0 : 0xdeadbeef);
        uint32_t result=chain_call(0x10060);
        if(g_trampoline_fn || hops!=2*(i%2) || cpu.gpr[9]!=42*(i%2) ||
           cpu.lr!=0x11040 || cpu.ctr!=target || cpu.gpr[11]!=1+i%2 ||
           cpu.gpr[2]!=0x20010 || cpu.gpr[13]!=0x10f00000) return 1;
        printf("%s[%" PRIu32 ",%" PRIu32 "]",i?",":"",result,output);
    }
    if(!chain_cycle()) return 2;
    target=0x100a0;
    chain_init(0x20010,0x10f00000);
    chain_request(7,0x20014,123);
    if(chain_call(0x10060)!=0xfffffffdu || !waiting.next || hops!=1) return 3;
    chain_init(0x20010,0x10f01000);
    if(chain_resume(0x10f00000,signal_pending)!=0xffffffffu) return 4;
    chain_request(5,0,0);
    if(chain_call(0x10060) || chain_resume(0x10f01000,signal_pending)!=0xffffffffu) return 5;
    if(chain_resume(0x10f00000,signal_pending) || signal_pending || hops!=2 ||
       cpu.gpr[4]!=123 || cpu.gpr[9]!=42 || cpu.lr!=0x11040 ||
       chain_resume(0x10f00000,1)!=0xffffffffu) return 6;
    puts("]}");
    return ferror(stdout);
}
#endif
