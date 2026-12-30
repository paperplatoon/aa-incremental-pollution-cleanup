#!/usr/bin/env python3
"""The game's local server: python3 tools/serve.py [port]. Like `python3 -m http.server`, but it tells the browser never to keep
a copy, so a reload always runs the files as they are on disk (the plain server lets browsers reuse old modules for hours)."""
import os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Fresh(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
print(f'http://localhost:{port}/')
ThreadingHTTPServer(('', port), Fresh).serve_forever()
