// Synchronous read-only VFS bridge inside a dedicated worker.
#include "runtime/syscalls/lv2_syscall_table.h"
static lv2_syscall_table table;
__attribute__((import_module("env"),import_name("file_op")))
extern int32_t file_op(uint32_t id,uint32_t a,uint64_t b,uint64_t n,uint32_t d);
__attribute__((import_module("env"),import_name("read32")))
extern uint32_t vm_read32(uint64_t address);
static int64_t host_file(ppu_context *ctx) {
    return file_op(ctx->gpr[11],LV2_ARG_U32(ctx,0),LV2_ARG_U64(ctx,1),
                   LV2_ARG_U64(ctx,2),LV2_ARG_U32(ctx,3));
}
static void lv2_syscall(ppu_context *ctx) {
    uint64_t id=ctx->gpr[11];
    if(id!=SYS_FS_OPEN && id!=SYS_FS_READ && id!=SYS_FS_CLOSE && id!=SYS_FS_LSEEK) __builtin_trap();
    lv2_syscall_dispatch(&table,ctx);
}
static void entry(ppu_context *ctx) {
#include "file.inc"
}
uint32_t code_byte(uint32_t i) {
    static const uint8_t code[]={
#include "file_bytes.inc"
    };
    return i<sizeof code ? code[i] : 256;
}
uint32_t run_file(uint32_t toc,uint32_t tls,uint32_t stack) {
    lv2_syscall_register(&table,SYS_FS_OPEN,host_file);
    lv2_syscall_register(&table,SYS_FS_READ,host_file);
    lv2_syscall_register(&table,SYS_FS_CLOSE,host_file);
    lv2_syscall_register(&table,SYS_FS_LSEEK,host_file);
    ppu_context c;
    ppu_context_init(&c);
    c.gpr[1]=stack; c.gpr[2]=toc; c.gpr[13]=tls; c.lr=0x11040;
    entry(&c);
    if(c.gpr[1]!=stack || c.gpr[2]!=toc || c.gpr[13]!=tls || c.lr!=0x11040)
        __builtin_trap();
    if(c.gpr[9]) {
        if((uint32_t)c.gpr[10]!=CELL_EBADF || (uint32_t)c.gpr[3]!=CELL_EBADF)
            __builtin_trap();
        return (uint32_t)c.gpr[9];
    }
    if(c.gpr[10] || c.gpr[3]) __builtin_trap();
    return (uint32_t)c.gpr[8];
}
