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
    # Integrate signed fixed-point deltas into the persistent guest pose.
.macro axis n
    lwz 6,96+\n(2)
    lwz 7,128+\n(2)
    add 6,6,7
    stw 6,128+\n(2)
.endm
    axis 0
    axis 4
    axis 8
    axis 12
    axis 16
    axis 20
    # Publish the next job, then consume its completion and first result.
    lwz 8,160(2)
    addi 8,8,1
    stw 8,160(2)
    li 11,1
    sc
    lwz 9,164(2)
    lwz 10,176(2)
    stw 9,168(2)
    blr
.data
.long 0x90010
.bss
.space 384
