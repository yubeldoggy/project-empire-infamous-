# r3 selects the horizontal displacement and the color gradient.
# Packet at r2: vertex count, three signed XY pairs, red and blue.
.text
.globl _start
_start:
    li 4,3
    stw 4,0(2)
    addi 4,3,-180
    stw 4,4(2)
    li 5,-95
    stw 5,8(2)
    addi 4,3,60
    stw 4,12(2)
    stw 5,16(2)
    addi 4,3,-60
    stw 4,20(2)
    li 5,115
    stw 5,24(2)
    addi 4,3,24
    stw 4,28(2)
    addi 4,3,128
    stw 4,32(2)
    blr
.data
.long 0x90010
.bss
.space 64
