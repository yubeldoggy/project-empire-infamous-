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
    if len(names)!=len({name.casefold() for name in names}): raise ValueError('Duplicate manifest path')
    items=[]
    for name in sorted(names):
        p=PurePosixPath(name)
        if not p.parts or ':' in name or any(part.endswith((' ','.')) for part in p.parts): raise ValueError('Unsafe component')
        if p.is_absolute() or '..' in p.parts or '\\' in name or p.as_posix()!=name: raise ValueError('Unsafe path')
        if p.parts[0] in ('references','local') and name not in ('references/README.md','local/README.md'): raise ValueError('Private input forbidden')
        if p.parts[0] not in ('docs','src','web','tests','tools','references','local') and name not in ('README.md','AGENTS.md','CLAUDE.md','.gitignore'): raise ValueError('Unexpected path')
        f=root/name
        if not f.is_file() or f.is_symlink() or not f.resolve().is_relative_to(root.resolve()) or any(a.is_symlink() for a in f.parents if a!=root and a.is_relative_to(root)): raise ValueError('Unsafe or missing file: '+name)
        if f.suffix not in ('.md','.json','.mjs','.js','.c','.h','.py','.html','.css','.wasm') and name!='.gitignore' and name not in (
            'src/platform/memory_demo.s','src/platform/file_demo.s',
            'src/platform/triangle.s','src/platform/cube.s'): raise ValueError('Unexpected extension')
        if f.suffix=='.wasm' and name!='web/wasm/empire.wasm': raise ValueError('Unknown binary')
        data=f.read_bytes()
        if f.suffix=='.wasm':
            if hashlib.sha256(data).hexdigest()!='ada88ea2217082a7485057826a314a9c7c4ddab0445147a8450d3b5217042692':
                raise ValueError('Review rebuilt WASM before packaging')
        elif b'\x00' in data:
            raise ValueError('Unexpected binary content')
        else:
            data.decode('utf-8')
        items.append((name,data))
    output=Path(output).resolve()
    if output.suffix.lower()!='.zip' or output.exists() and output.stat().st_nlink>1:
        raise ValueError('Unsafe output')
    if output.is_relative_to(root.resolve()) and not output.is_relative_to((root/'dist').resolve()): raise ValueError('Output must be outside project or in dist/')
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in items:
            info=zipfile.ZipInfo('Project-Empire/'+name,date_time=(2026,12,10,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16;z.writestr(info,data,compresslevel=9)
    return {'files':len(items),'sha256':hashlib.sha256(output.read_bytes()).hexdigest()}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,default=ROOT/'dist/Project-Empire-v0.1.0.zip');a=p.parse_args();print(json.dumps(package(a.output),indent=2))
