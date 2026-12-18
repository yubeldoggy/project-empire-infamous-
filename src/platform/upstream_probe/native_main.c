#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>
uint64_t empire_upstream_probe(unsigned which, uint32_t seed);
int main(void) {
    const uint32_t seeds[]={0,1,0x12345678u,0xffffffffu,0x80000000u};
    for (unsigned s=0;s<sizeof seeds/sizeof seeds[0];++s)
        for (unsigned i=0;i<9;++i)
            printf("%08" PRIx32 " %u %016" PRIx64 "\n",seeds[s],i,empire_upstream_probe(i,seeds[s]));
    return 0;
}
