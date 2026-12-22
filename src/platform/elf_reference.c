// Independent Linux reference for the two fixed synthetic layouts only.
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <endian.h>
#include <stdlib.h>

#define REQUIRE(x) do { if (!(x)) exit(2); } while (0)
static unsigned char file[0x240], ram[0x40000], tls[16];
static uint32_t word(const unsigned char *p) {
    uint32_t n;
    memcpy(&n,p,4);
    return be32toh(n);
}
static uint32_t field(unsigned p) {
    REQUIRE(word(file+p)==0);
    return word(file+p+4);
}
static void load(int version) {
    unsigned length=version==2 ? 0x224 : 0x240;
    REQUIRE(fread(file,1,length,stdin)==length);
    REQUIRE(!memcmp(file,"\177ELF\2\2\1",7) && word(file+12)==0x50455430u+version);
    REQUIRE(field(32)==64 && word(file+54)==0x00380003);
    memset(ram,0,sizeof ram);
    unsigned entry=field(24), base[2], size[2], len[2], flags[2];
    for(unsigned i=0;i<2;i++) {
        unsigned p=64+56*i, off=field(p+8);
        base[i]=field(p+16); size[i]=field(p+40); len[i]=field(p+32);
        flags[i]=word(file+p+4);
        REQUIRE(word(file+p)==1 && flags[i]==(i?6u:5u));
        REQUIRE(off<=length && len[i]<=length-off && len[i]>=4 && len[i]<=size[i]);
        REQUIRE(base[i]<=sizeof ram && size[i]<=sizeof ram-base[i]);
        memcpy(ram+base[i],file+off,len[i]);
    }
    REQUIRE(base[0]+size[0]<=base[1] && size[1]>=16);
    printf("[%u",entry);
    for(unsigned i=0;i<2;i++)
        printf(",%u,%u,%u,%u,%u",base[i],size[i],len[i],flags[i],word(ram+base[i]));
    printf(",%u",word(ram+base[1]+size[1]-4));
    unsigned pos=field(184);
    REQUIRE(pos<=length && field(208)<=length-pos);
    if(version==2) {
        REQUIRE(entry==base[1] && len[1]>=8 && word(file+176)==7 && field(208)==4 && field(216)==16);
        unsigned pc=word(ram+entry), toc=word(ram+entry+4);
        REQUIRE(pc==base[0] && toc>=base[1] && toc<=base[1]+len[1]-4);
        memcpy(tls,file+pos,4);
        printf(",%u,%u,%u,%u,%u,%u",pc,toc,0x10f00000,word(ram+toc),word(tls),word(tls+12));
    } else {
        REQUIRE(entry==base[0] && word(file+176)==0x60000001 && field(208)==20);
        REQUIRE(!memcmp(file+pos,"demoMath\0\0\0\0\0\0\0",16));
        printf(",\"demoMath\",%u",word(file+pos+16));
    }
    putchar(']');
}
int main(void) {
    putchar('['); load(2); putchar(','); load(3); puts("]");
    return ferror(stdout) || getchar()!=EOF;
}
