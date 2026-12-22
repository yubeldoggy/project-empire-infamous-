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
    # NV4097 FIFO at TOC+36. Incrementing clear pair, begin, draw, end.
    lis 4,8
    ori 4,4,0x1d90
    stw 4,36(2)
    lis 4,-244
    ori 4,4,0x1728
    stw 4,40(2)
    li 4,0xf1
    stw 4,44(2)
    lis 5,4
    ori 5,5,0x1808
    stw 5,48(2)
    li 4,5
    stw 4,52(2)
    addi 4,5,12
    stw 4,56(2)
    lis 4,512
    stw 4,60(2)
    stw 5,64(2)
    li 4,0
    stw 4,68(2)
    blr
.data
.long 0x90010
.bss
.space 96
