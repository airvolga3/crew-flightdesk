from pathlib import Path
from os import environ
from json import dumps
from base64 import b64encode
from hashlib import sha256
project = Path(__file__).resolve().parent
root = project / 'src'
docs = project / 'docs'
scripts = ['flight-data.js','calendar-data.js','documents.js','model.js','scheduled-workspace.js','map-base.js','map.js',
           'journey-model.js','archive-model.js','aircraft-handover.js','duty-schedule.js','crew-logistics.js','briefing-decisions.js','preflight-checklist.js','planner-model.js','crew-storage.js','dictation.js','actual-voice.js','crew-desk.js','archive-ui.js','fuel-order-ui.js',
           'map-interaction.js','planner-ui.js','route-proposal-ui.js','role-briefing.js','team-sync.js','team-journal.js','tech-journal-ui.js','tech-handover-ui.js','station-ui.js','weather-sample.js','live-weather-ui.js','ui.js','crew-notifications.js','calendar-ui.js','fullscreen-map.js']
def encoded_asset(name, media_type):
    encoded = b64encode((root/name).read_bytes()).decode('ascii')
    return f'url(data:{media_type};base64,{encoded})'

winter = (root/'winter-theme.css').read_text()
for variant, image in {
    'IL76': 'winter-il76.jpg',
    'AN124': 'winter-ruslan.jpg',
    'B737': 'winter-b737.jpg',
    'B747': 'winter-b747.jpg',
    'FLEECE': 'winter-fleece.jpg',
}.items():
    winter = winter.replace(f'WINTER_{variant}_ASSET', encoded_asset(image, 'image/jpeg'))
font_license = (root/'fonts/OFL-IBM-Plex.txt').read_text()
head = ((root/'header.html').read_text()
        .replace('<!-- CREW_FONT_LICENSE -->', f'<!--\n{font_license}-->')
        .replace('CREW_PLEX_ROMAN', encoded_asset('fonts/ibm-plex-sans-roman.woff2', 'font/woff2'))
        .replace('/* CREW_VISUAL_THEME */',(root/'visual-theme.css').read_text())
        .replace('/* CREW_WINTER_THEME */',winter)
        .replace('/* CREW_PLANNER */',(root/'planner.css').read_text())
        .replace('/* CREW_CALENDAR */',(root/'calendar.css').read_text())
        .replace('/* CREW_FULLSCREEN_MAP */',(root/'fullscreen-map.css').read_text()))
body = '\n'.join((root/file).read_text() for file in scripts)
for name in ['FLIGHTDESK_SYNC_API', 'FLIGHTDESK_TEAM_PORTAL']:
    body = body.replace(f"'__{name}__'", dumps(environ.get(name, '').rstrip('/')))
foot = '\n</script>\n</body>\n</html>\n'
install = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="icon" href="icon-192.png">'''
register = '''
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {
    const status = document.getElementById('pwa-status');
    status.textContent = 'Автономное открытие пока недоступно.';
    status.hidden = false;
  });
}
'''
(docs/'index.html').write_text(head.replace('<!-- APP_INSTALL_LINKS -->', install)
     + body + register + foot)
worker = (root/'crew-service-worker.js').read_text()
fingerprint = sha256(worker.encode())
for name in ['index.html','manifest.webmanifest','icon-192.png','icon-512.png']:
    fingerprint.update((docs/name).read_bytes())
(docs/'service-worker.js').write_text(worker.replace('__CREW_BUILD_ID__',fingerprint.hexdigest()[:14]))
