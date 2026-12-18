import argparse, hashlib, json, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--dir', type=Path, default=ROOT/'references')
    args=parser.parse_args()
    status=0
    for item in json.loads((ROOT/'docs/source-lock.json').read_text()):
        path=args.dir/item['file']
        if not path.is_file():
            print(f'MISSING {path.name} (ZIP required for hash)'); status=1; continue
        h=hashlib.sha256()
        with path.open('rb') as stream:
            for block in iter(lambda:stream.read(1024*1024),b''): h.update(block)
        with zipfile.ZipFile(path) as archive: count=sum(not x.is_dir() for x in archive.infolist())
        match=h.hexdigest()==item['sha256'] and count==item['files']
        print(f'{"MATCH" if match else "DIFFERENT"} {path.name} {count} files {h.hexdigest()}')
        status |= int(not match)
    return status
if __name__=='__main__': raise SystemExit(main())
