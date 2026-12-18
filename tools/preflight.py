"""Report local tool availability; no installs, network or external execution."""
import json, platform, shutil, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
if __name__=='__main__':
    print(json.dumps({'platform':platform.system(),'python':platform.python_version(),'tools':{name:bool(shutil.which(name)) for name in ['git','node','clang','wasm-ld','cmake','ninja','emcc','wsl']},'wasm_present':(ROOT/'web/wasm/empire.wasm').is_file(),'note':'Presence only; versions, SDK, SDL2 and runtime must be validated separately.'},indent=2))
    sys.exit(0 if sys.version_info >= (3,10) and shutil.which('node') else 1)
