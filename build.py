from pathlib import Path
from base64 import b64encode
from hashlib import sha256
project = Path(__file__).resolve().parent
root = project / 'src'
docs = project / 'docs'
scripts = ['flight-data.js','documents.js','model.js','map-base.js','map.js',
           'journey-model.js','planner-model.js','crew-storage.js','crew-desk.js',
           'map-interaction.js','planner-ui.js','ui.js']
def encoded_asset(name):
    return 'url(data:image/jpeg;base64,' + b64encode((root/name).read_bytes()).decode('ascii') + ')'

winter = (root/'winter-theme.css').read_text()
winter = winter.replace('WINTER_ART_ASSET',encoded_asset('winter-ruslan.jpg'))
winter = winter.replace('WINTER_FLEECE_ASSET',encoded_asset('winter-fleece.jpg'))
head = ((root/'header.html').read_text()
        .replace('/* CREW_VISUAL_THEME */',(root/'visual-theme.css').read_text())
        .replace('/* CREW_WINTER_THEME */',winter)
        .replace('/* CREW_PLANNER */',(root/'planner.css').read_text()))
body = '\n'.join((root/file).read_text() for file in scripts)
foot = '\n</script>\n</body>\n</html>\n'
install = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="icon" href="icon-192.png">'''
register = '''
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {
    document.getElementById('pwa-status').textContent = 'Автономное открытие пока недоступно.';
  });
}
'''
(docs/'index.html').write_text(head.replace('<!-- APP_INSTALL_LINKS -->', install)
    .replace('DEMO 707 · два плеча','<span id="pwa-status">DEMO 707 · два плеча</span>') + body + register + foot)
worker = (root/'crew-service-worker.js').read_text()
fingerprint = sha256(worker.encode())
for name in ['index.html','manifest.webmanifest','icon-192.png','icon-512.png']:
    fingerprint.update((docs/name).read_bytes())
(docs/'service-worker.js').write_text(worker.replace('__CREW_BUILD_ID__',fingerprint.hexdigest()[:14]))
