// One isolated context. No peer processors, thread scheduling or reservations.
#include <stdlib.h>
#include <stdio.h>
#define getenv(key) ((char*)0)
#define fprintf(...) ((void)0)
#include "runtime/spu/spu_helpers.h"
#include "runtime/spu/spu_dma.h"
// No demand paging or other SPUs in this fixed, precommitted test.
LPVOID VirtualAlloc(LPVOID a,SIZE_T b,DWORD c,DWORD d){__builtin_trap();}
SIZE_T VirtualQuery(LPCVOID a,PMEMORY_BASIC_INFORMATION b,SIZE_T c){__builtin_trap();}
int g_spu_dma_log,g_cri_video_dma,g_spu_ls_watch_n,g_spu_smc_watch;
uint32_t g_barrier_sync_watch,g_spu_image_src_ea,g_spu_image_ls_start,g_spu_image_span;
void (*g_spu_put_hook)(uint32_t,uint32_t);
void spu_overlay_note_get(spu_context *c,uint32_t p,const uint8_t *b,uint32_t n){}
unsigned *spu_ls_watch_list(int *n){*n=0;return NULL;}
void spu_ls_watch_slow(uint32_t p,int w,const uint8_t *b,uint32_t pc,uint32_t lr){__builtin_trap();}
void spu_lockguard_check(spu_context *c,uint32_t a,const uint8_t *b,uint32_t n,const char *s){}
int spu_coh_is_reserved(uint32_t p){return 0;}
void spu_coh_notify_write_except(uint32_t p,const void *self){}
void spu_lockline_lock(void){}
void spu_lockline_unlock(void){}
unsigned long long ps3_ms_now(void){return 0;}
static uint8_t ram[131072], local[SPU_LS_SIZE];
#define memory (ram+65536)
static spu_context ctx;
uint8_t *vm_base=ram;
uint8_t g_vm_page_bitmap[8192]={3};
static uint32_t get(unsigned p) {
    uint32_t x;
    memcpy(&x,memory+p,4);
    return __builtin_bswap32(x);
}
static void put(unsigned p,uint32_t x) {
    x=__builtin_bswap32(x);
    memcpy(memory+p,&x,4);
}
uint32_t lane(unsigned i) {return i<4 ? get(512+4*i) : 0;}
int transfer(uint32_t seed) {
    ctx.ls=local;
    memset(ram,0xa5,sizeof ram);
    memset(local,0x5a,sizeof local);
    if(mfc_do_transfer(&ctx,SPU_LS_SIZE-16,0x10100,32,0x40)!=-1)return 5;
    // This pinned runtime drops malformed transfers with status zero.
    if(mfc_do_transfer(&ctx,128,0x10100,MFC_MAX_DMA_SIZE+16,0x20)!=0)return 6;
    for(unsigned i=256;i<256+MFC_MAX_DMA_SIZE+16;i++)if(memory[i]!=0xa5)return 7;
    for(unsigned i=0;i<4;i++){
        put(256+4*i,seed+i);
        put(272+4*i,7*i+1);
    }
    if(mfc_do_transfer(&ctx,128,0x10100,32,0x40))return 1;
    u128 a=spu_ls_read128(&ctx,128), b=spu_ls_read128(&ctx,144);
    spu_ls_write128(&ctx,160,spu_xor(spu_a(a,b),b));
    if(mfc_do_transfer(&ctx,160,0x10200,16,0x20))return 2;
    if(memory[511]!=0xa5 || memory[528]!=0xa5 || local[127]!=0x5a || local[176]!=0x5a)return 3;
    for(unsigned i=0;i<4;i++)if(lane(i)!=((seed+i+7*i+1)^(7*i+1)))return 4;
    return 0;
}
#ifdef CUBE_DMA
#ifdef HALF_JOB
enum { components=12 };
static uint32_t args[14], transformed[12];
uint32_t *job_buffer(void){return args;}
#else
enum { components=24 };
#endif
// Private, synchronous mailbox. Stage the PPU words in the isolated EA page.
uint32_t geometry_job(uint32_t id,const uint32_t *input,uint32_t *output) {
    static uint32_t completed;
    if(!id || id!=(completed==UINT32_MAX ? 1u : completed+1u))return 0;
    ctx.ls=local;
    enum { bytes=components*4 };
    for(unsigned i=0;i<components;i++){
        put(256+4*i,input[i]);
        put(256+bytes+4*i,i%3==2 ? 0 : input[components+i%3]);
    }
    if(mfc_do_transfer(&ctx,128,0x10100,2*bytes,0x40))return 0;
    for(unsigned offset=0;offset<bytes;offset+=16){
        u128 v=spu_ls_read128(&ctx,128+offset);
        u128 shift=spu_ls_read128(&ctx,128+bytes+offset);
        // Convert unit positions to the same fixed point as the controls.
        u128 scaled=spu_xor(v,v);
        for(unsigned factor=100000;factor;factor>>=1){
            if(factor&1)scaled=spu_a(scaled,v);
            v=spu_a(v,v);
        }
        spu_ls_write128(&ctx,320+offset,spu_a(scaled,shift));
    }
    if(mfc_do_transfer(&ctx,320,0x10200,bytes,0x20))return 0;
    for(unsigned i=0;i<components;i++)output[i]=get(512+4*i);
    completed=id;
    return id;
}
#ifdef HALF_JOB
uint32_t *run_half(uint32_t id){
    return geometry_job(id,args,transformed)==id && id ? transformed : NULL;
}
#endif
#elif !defined(__EMSCRIPTEN__)
int main(void) {
    uint32_t seeds[]={0,0xffffffffu,0x12345678u};
    for(unsigned i=0;i<3;i++){
        int rc=transfer(seeds[i]);
        if(rc){printf("DMA failure %d: %x %x %x %x\n",rc,lane(0),lane(1),lane(2),lane(3));return rc;}
    }
    puts("GCC: DMA OK");
}
#endif
