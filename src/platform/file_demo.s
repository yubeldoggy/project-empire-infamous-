# Read the first four bytes of the mounted demo resource.
.text
.globl _start
_start:
    addi 3,2,16
    li 4,0
    addi 5,2,48
    li 11,801
    sc
    addi 9,3,0
    addi 3,2,96
    li 4,0
    addi 5,2,80
    li 11,801
    sc
    lwz 3,80(2)
    li 4,-4
    li 5,2
    addi 6,2,72
    li 11,818
    sc
    lwz 3,80(2)
    addi 4,2,84
    li 5,8
    addi 6,2,88
    li 11,802
    sc
    lwz 3,48(2)
    addi 4,2,56
    li 5,4
    addi 6,2,64
    li 11,802
    sc
    addi 10,3,0
    lwz 3,80(2)
    li 11,804
    sc
    lwz 3,48(2)
    li 11,804
    sc
    lwz 8,56(2)
    blr
.data
.long 0x60010
.space 28
.asciz "demo/message.txt"
.space 63
.asciz "demo/block.bin"
.bss
.space 128
