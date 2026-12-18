/* Original test-only PPU semantic adapter. No instruction decoder, loader,
 * guest execution loop, external code, or claim of full PS3 compatibility. */
#include <stdint.h>
uint32_t empire_mem_access_ok(uint32_t, uint32_t, uint32_t);
uint64_t empire_mem_read(uint32_t, uint32_t, uint32_t);
uint32_t empire_mem_write(uint32_t, uint32_t, uint32_t, uint64_t);
static uint64_t gpr[32], cia, lr, ctr;
static uint32_t cr, xer;
uint32_t empire_ppu_fixture_version(void) { return 1; }
void empire_ppu_reset(void) {
    for (uint32_t i=0;i<32;i++) gpr[i]=0;
    cia=lr=ctr=0; cr=xer=0;
}
uint32_t empire_ppu_set_gpr(uint32_t r,uint64_t v) { if(r>=32) return 0; gpr[r]=v; return 1; }
uint64_t empire_ppu_get_gpr(uint32_t r) { return r<32?gpr[r]:0; }
/* control indices: 0 CIA, 1 LR, 2 CTR, 3 CR, 4 XER. */
uint32_t empire_ppu_set_control(uint32_t r,uint64_t v) {
    switch(r) {
        case 0: if(v&3u) return 0; cia=v; break;
        case 1: lr=v; break;
        case 2: ctr=v; break;
        case 3: if(v>UINT32_MAX) return 0; cr=(uint32_t)v; break;
        case 4: if(v>UINT32_MAX) return 0; xer=(uint32_t)v; break;
        default: return 0;
    } return 1;
}
uint64_t empire_ppu_get_control(uint32_t r) {
    switch(r) {case 0:return cia;case 1:return lr;case 2:return ctr;case 3:return cr;case 4:return xer;default:return 0;}
}
static uint64_t base(uint32_t a) { return a?gpr[a]:0; }
static uint32_t s16(int32_t x) { return x>=-32768 && x<=32767; }
/* Numeric operations are adapter IDs, NOT PowerPC opcode encodings.
 * 0 success, 1 invalid operand/op, 2 synthetic memory fault. Faults leave state unchanged.
 * d = destination (source for stores), a,b = source registers. */
uint32_t empire_ppu_step(uint32_t op,uint32_t d,uint32_t a,uint32_t b,int32_t imm) {
    if(d>=32 || a>=32 || b>=32) return 1;
    uint64_t next=cia+4u, ea, value;
    uint32_t width;
    switch(op) {
        case 1: /* addi */ if(!s16(imm)) return 1; gpr[d]=base(a)+(uint64_t)(int64_t)imm; break;
        case 2: /* addis */ if(!s16(imm)) return 1; gpr[d]=base(a)+((uint64_t)(int64_t)imm<<16); break;
        case 3: /* ori */ if(imm<0||imm>65535) return 1; gpr[d]=gpr[a]|(uint32_t)imm; break;
        case 4: /* add (no OE/Rc) */ gpr[d]=gpr[a]+gpr[b]; break;
        case 5: /* xor (no Rc) */ gpr[d]=gpr[a]^gpr[b]; break;
        case 6: case 7: case 8: case 9: /* lwz/stw/ld/std (non-update) */
            width=(op==6||op==7)?4u:8u;
            if(!s16(imm)||(width==8u && (imm%4)!=0)) return 1;
            ea=base(a)+(uint64_t)(int64_t)imm;
            /* Fixture policy: full address must fit flat arena; natural alignment required. */
            if(ea>UINT32_MAX || !empire_mem_access_ok((uint32_t)ea,width,1)) return 2;
            if(op==6||op==8) gpr[d]=empire_mem_read((uint32_t)ea,width,1);
            else {value=gpr[d]; if(width==4u) value&=UINT32_MAX;
                if(!empire_mem_write((uint32_t)ea,width,1,value)) return 2;}
            break;
        case 10: case 11: /* b/bl relative; displacement in bytes */
            if(imm < -33554432 || imm > 33554428 || imm%4) return 1;
            if(op==11) lr=next;
            next=cia+(uint64_t)(int64_t)imm; break;
        case 12: /* blr (unconditional) */ next=lr&~UINT64_C(3); break;
        case 13: { /* cmpd: d = CR field, signed compare using biased unsigned order */
            if(d>=8) return 1;
            uint64_t x=gpr[a]^ (UINT64_C(1)<<63), y=gpr[b]^(UINT64_C(1)<<63);
            uint32_t field=(x<y?8u:x>y?4u:2u)|((xer>>31)&1u), shift=28u-4u*d;
            cr=(cr&~(15u<<shift))|(field<<shift); break;
        }
        default:return 1;
    }
    cia=next; return 0;
}
