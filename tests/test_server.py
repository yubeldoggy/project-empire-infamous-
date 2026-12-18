import sys, threading, unittest
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from serve import make_server
class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=make_server(0)
        cls.worker=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.worker.start()
        cls.url=f'http://127.0.0.1:{cls.server.server_port}'
    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.worker.join()
    def test_headers(self):
        with urlopen(self.url+'/') as r:
            self.assertEqual(r.headers['Cross-Origin-Opener-Policy'],'same-origin')
            self.assertEqual(r.headers['Cross-Origin-Embedder-Policy'],'require-corp')
            self.assertIn(b'Project Empire',r.read())
    def test_wasm(self):
        with urlopen(self.url+'/wasm/empire.wasm') as r:
            self.assertEqual(r.headers.get_content_type(),'application/wasm');self.assertEqual(r.read(4),b'\x00asm')
    def test_private_paths(self):
        for path in ['/../local/README.md','/../references/README.md','/AGENTS.md']:
            with self.assertRaises(HTTPError) as e: urlopen(self.url+path)
            self.assertEqual(e.exception.code,404)
    def test_directory_listing_disabled(self):
        with self.assertRaises(HTTPError) as e: urlopen(self.url+'/wasm/')
        self.assertEqual(e.exception.code,403)
