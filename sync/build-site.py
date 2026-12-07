from base64 import b64encode
from json import dumps
from os import environ
from pathlib import Path
from subprocess import run
import sys

project = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]).resolve()
site_origin = sys.argv[2].rstrip('/')
run([sys.executable, str(project / 'build.py')], env={**environ, 'FLIGHTDESK_SYNC_API': site_origin}, check=True)
run([sys.executable, str(project / 'sync/build.py'), str(output)], check=True)
assets = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json'),
    '/service-worker.js': ('service-worker.js', 'text/javascript'),
    '/icon-192.png': ('icon-192.png', 'image/png'),
    '/icon-512.png': ('icon-512.png', 'image/png'),
}
with output.open('a') as stream:
    stream.write('\nconst hostedFiles = ' + dumps({
        path: [content_type, b64encode((project / 'docs' / filename).read_bytes()).decode('ascii')]
        for path, (filename, content_type) in assets.items()
    }) + ';\n')
