# Vertices indexed by the signs of x, y and z.
.text
.globl _start
_start:
    li 4,-1
    li 5,1
.macro vertex offset,x,y,z
    stw \x,\offset(2)
    stw \y,\offset+4(2)
    stw \z,\offset+8(2)
.endm
    vertex 0,4,4,4
    vertex 12,5,4,4
    vertex 24,4,5,4
    vertex 36,5,5,4
    vertex 48,4,4,5
    vertex 60,5,4,5
    vertex 72,4,5,5
    vertex 84,5,5,5
    blr
.data
.long 0x90010
.bss
.space 256
