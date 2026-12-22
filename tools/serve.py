from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse

WEB = Path(__file__).resolve().parents[1] / 'web'
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.wasm':'application/wasm', '.mjs':'text/javascript'}
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def list_directory(self, path):
        self.send_error(403, 'Directory listing disabled')
        return None
    def translate_path(self, path):
        candidate = Path(super().translate_path(path)).resolve()
        root = Path(self.directory).resolve()
        if not candidate.is_relative_to(root):
            return str(root / '__not_found__')
        return str(candidate)

def make_server(port=8080, cube=False):
    root = WEB.parent / 'build/pe006-cube' if cube else WEB
    return ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=str(root)))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--cube', action='store_true')
    args=parser.parse_args()
    with make_server(args.port, args.cube) as server:
        print(f'Project Empire: http://127.0.0.1:{server.server_port}', flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
if __name__ == '__main__': main()
