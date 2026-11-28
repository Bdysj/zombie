#!/usr/bin/env python3
"""仅提供植物设计目录的本机Three.js预览，不安装依赖。"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import argparse
import errno

ROOT = Path(__file__).resolve().parent

class PreviewHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def translate_path(self, path):
        resolved = Path(super().translate_path(path)).resolve()
        if resolved != ROOT and ROOT not in resolved.parents:
            return str(ROOT / '__outside_root_blocked__')
        return str(resolved)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8767, help='默认8767；占用时自动选择空闲端口')
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('port必须在0到65535之间')
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), PreviewHandler)
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
        server = ThreadingHTTPServer(('127.0.0.1', 0), PreviewHandler)
    port = server.server_address[1]
    print('Three.js植物预览：http://127.0.0.1:' + str(port) + '/preview.html', flush=True)
    print('仅服务目录：' + str(ROOT) + '；Ctrl+C停止。', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
