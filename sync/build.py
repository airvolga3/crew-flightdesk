from pathlib import Path
import sys

project = Path(__file__).resolve().parents[1]
src = project / 'src'
sync = project / 'sync'
output = Path(sys.argv[1])
output.parent.mkdir(parents=True, exist_ok=True)
model_files = ['flight-data.js', 'documents.js', 'model.js', 'briefing-decisions.js', 'preflight-checklist.js']
service = '\n\n'.join((src / name).read_text() for name in model_files) + '\n\n' + (sync / 'service.js').read_text()
if output.suffix == '.mjs':
    entrypoint = '\nexport { createSyncService, ofpKey, preparationItem };\n'
else:
    entrypoint = (sync / 'worker.js').read_text()
output.write_text(service + '\n' + entrypoint)
