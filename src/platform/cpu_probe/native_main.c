#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>
uint64_t empire_ppu(unsigned,uint64_t,uint64_t);
uint32_t empire_spu(unsigned,unsigned,uint32_t,uint32_t);
int main(void){
    uint64_t a,b; unsigned kind,op,lane;
    while(scanf("%u %u %u %" SCNx64 " %" SCNx64,&kind,&op,&lane,&a,&b)==5){
        uint64_t r=kind==0?empire_ppu(op,a,b):empire_spu(op,lane,(uint32_t)a,(uint32_t)b);
        printf("%016" PRIx64 "\n",r);
    }
    return feof(stdin)?0:1;
}
