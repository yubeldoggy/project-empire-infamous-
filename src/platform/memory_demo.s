# Bare PowerPC64 big-endian test. The host supplies r2 and the return link.
.text
.globl _start
_start:
    mflr 10
    lis 3,1
    li 4,512
    addi 5,2,32
    li 11,348
    sc
    lwz 3,32(2)
    bl roundtrip
    li 11,349
    sc
    mtlr 10
    blr
.org 64
roundtrip:
    li 7,42
    stw 7,0(3)
    lwz 8,0(3)
    stw 8,36(2)
    blr

# Data segment supplies the TOC address and zero-filled result slots.
.data
.long 0x20010
.long 0
.bss
.space 56
