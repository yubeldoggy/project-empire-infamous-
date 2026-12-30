import json, tempfile, unittest, zipfile
from pathlib import Path
from tools.package import package

class PackageTest(unittest.TestCase):
    def test_allowlist_and_determinism(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/'src';(root/'docs').mkdir(parents=True);(root/'local').mkdir();(root/'local/secret.elf').write_bytes(b'private');(root/'README.md').write_text('sample');(root/'docs/package-files.json').write_text(json.dumps(['README.md','docs/package-files.json']));a=Path(d)/'a.zip';b=Path(d)/'b.zip';self.assertEqual(package(a,root),package(b,root));
            with zipfile.ZipFile(a) as z:self.assertEqual(z.namelist(),['Project-Empire/README.md','Project-Empire/docs/package-files.json'])
    def test_private_paths_denied(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'docs').mkdir();m=root/'docs/package-files.json';
            for name in ('../outside.md','local/game.elf','references/code.c','web/unknown.wasm'):
                m.write_text(json.dumps([name]));
                with self.subTest(name=name),self.assertRaises(ValueError):package(root/'dist/a.zip',root)

    def test_windows_aliases_and_output(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            (root/'docs').mkdir()
            (root/'README.md').write_text('ok')
            m=root/'docs/package-files.json'
            for names in [['README.md','readme.md'],['docs/a:stream.md'],['docs/a./x.md']]:
                m.write_text(json.dumps(names))
                with self.assertRaises(ValueError):
                    package(root/'dist/test.zip',root)
            m.write_text(json.dumps(['README.md']))
            with self.assertRaises(ValueError):
                package(root/'dist/test.txt',root)

    def test_unreviewed_binary(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            (root/'docs').mkdir()
            (root/'web/wasm').mkdir(parents=True)
            for name in ('web/wasm/empire.wasm','web/sample.js'):
                (root/name).write_bytes(bytes(8))
                (root/'docs/package-files.json').write_text(json.dumps([name]))
                with self.assertRaises(ValueError):
                    package(root/'dist/test.zip',root)
