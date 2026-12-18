"""Build a deterministic PRIVATE handoff ZIP of explicit starter files.
Never scan or package references, local game data, build outputs or credentials.
Review the allowlist and licenses before any public distribution.
"""
import argparse, hashlib, json, zipfile
from pathlib import Path, PurePosixPath
ROOT=Path(__file__).resolve().parents[1]
MANIFEST=ROOT/'docs/package-files.json'


def package(output, root=ROOT):
    names=json.loads((root/'docs/package-files.json').read_text(encoding='utf-8'))
    if len(names)!=len(set(names)): raise ValueError('Duplicate manifest path')
    items=[]
    for name in sorted(names):
        p=PurePosixPath(name)
        if p.is_absolute() or '..' in p.parts or '\\' in name or p.as_posix()!=name: raise ValueError('Unsafe path')
        if p.parts[0] in ('references','local') and name not in ('references/README.md','local/README.md'): raise ValueError('Private input forbidden')
        if p.parts[0] not in ('docs','src','web','tests','tools','references','local') and name not in ('README.md','AGENTS.md','CLAUDE.md','.gitignore'): raise ValueError('Unexpected path')
        f=root/name
        if not f.is_file() or f.is_symlink() or not f.resolve().is_relative_to(root.resolve()) or any(a.is_symlink() for a in f.parents if a!=root and a.is_relative_to(root)): raise ValueError('Unsafe or missing file: '+name)
        if f.suffix not in ('.md','.json','.mjs','.js','.c','.h','.py','.html','.css','.wasm') and name!='.gitignore': raise ValueError('Unexpected extension')
        if f.suffix=='.wasm' and name!='web/wasm/empire.wasm': raise ValueError('Unknown binary')
        items.append((name,f.read_bytes()))
    output=Path(output).resolve()
    if output.is_relative_to(root.resolve()) and not output.is_relative_to((root/'dist').resolve()): raise ValueError('Output must be outside project or in dist/')
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in items:
            info=zipfile.ZipInfo('Project-Empire/'+name,date_time=(2026,12,10,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16;z.writestr(info,data,compresslevel=9)
    return {'files':len(items),'sha256':hashlib.sha256(output.read_bytes()).hexdigest()}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,default=ROOT/'dist/Project-Empire-v0.1.0.zip');a=p.parse_args();print(json.dumps(package(a.output),indent=2))
