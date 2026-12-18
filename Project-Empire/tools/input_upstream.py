"""Validate fixture constants against the original cellPad header; no SDL or guest execution."""
import argparse
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

SOURCE = r'''
#include <stdio.h>
#include <stddef.h>
#include "libs/input/cellPad.h"
#define CHECK(c) do { if (!(c)) { fprintf(stderr,"FAIL: %s\n", #c); return 1; } ++n; } while (0)
int main(void) {
 int n=0;
 CHECK(sizeof(CellPadData)==132); CHECK(offsetof(CellPadData,len)==0); CHECK(offsetof(CellPadData,button)==4);
 CHECK(CELL_PAD_MAX_CODES==64); CHECK(CELL_PAD_LEN_CHANGE_DEFAULT==8);
 CHECK(CELL_PAD_BTN_OFFSET_DIGITAL1==2); CHECK(CELL_PAD_BTN_OFFSET_DIGITAL2==3);
 CHECK(CELL_PAD_BTN_OFFSET_ANALOG_RIGHT_X==4); CHECK(CELL_PAD_BTN_OFFSET_ANALOG_RIGHT_Y==5);
 CHECK(CELL_PAD_BTN_OFFSET_ANALOG_LEFT_X==6); CHECK(CELL_PAD_BTN_OFFSET_ANALOG_LEFT_Y==7);
 CHECK(CELL_PAD_CTRL_SELECT==1); CHECK(CELL_PAD_CTRL_L3==2); CHECK(CELL_PAD_CTRL_R3==4); CHECK(CELL_PAD_CTRL_START==8);
 CHECK(CELL_PAD_CTRL_UP==16); CHECK(CELL_PAD_CTRL_RIGHT==32); CHECK(CELL_PAD_CTRL_DOWN==64); CHECK(CELL_PAD_CTRL_LEFT==128);
 CHECK(CELL_PAD_CTRL_L2==256); CHECK(CELL_PAD_CTRL_R2==512); CHECK(CELL_PAD_CTRL_L1==1024); CHECK(CELL_PAD_CTRL_R1==2048);
 CHECK(CELL_PAD_CTRL_TRIANGLE==4096); CHECK(CELL_PAD_CTRL_CIRCLE==8192); CHECK(CELL_PAD_CTRL_CROSS==16384); CHECK(CELL_PAD_CTRL_SQUARE==32768);
 printf("cellPad header: %d/%d checks passed\n",n,n); return 0;
}
'''

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--zip',type=Path,required=True);p.add_argument('--cc',default='clang');args=p.parse_args()
    cc=shutil.which(args.cc)
    if not cc:
        print('BLOCKED: compiler not found');return 1
    with tempfile.TemporaryDirectory(prefix='empire-input-') as tmp,zipfile.ZipFile(args.zip) as z:
        root=Path(tmp)
        for name in ['libs/input/cellPad.h','include/ps3emu/ps3types.h','include/ps3emu/error_codes.h']:
            target=root/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(z.read('ps3recomp-master/'+name))
        src=root/'check.c';src.write_text(SOURCE);exe=root/'check.exe'
        subprocess.run([cc,'-std=c11','-I',str(root),'-I',str(root/'include'),str(src),'-o',str(exe)],check=True,timeout=60)
        subprocess.run([str(exe)],check=True,timeout=60)
    return 0
if __name__=='__main__':raise SystemExit(main())
