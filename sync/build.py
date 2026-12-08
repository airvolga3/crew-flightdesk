from pathlib import Path
import sys

project = Path(__file__).resolve().parents[1]
src = project / 'src'
sync = project / 'sync'
output = Path(sys.argv[1])
output.parent.mkdir(parents=True, exist_ok=True)
model_files = ['flight-data.js', 'documents.js', 'model.js', 'journey-model.js', 'archive-model.js', 'aircraft-handover.js', 'briefing-decisions.js', 'preflight-checklist.js', 'duty-schedule.js', 'planner-model.js', 'weather-sample.js']
service = '\n\n'.join((src / name).read_text() for name in model_files) + '\n\n' + '\n\n'.join((sync / name).read_text() for name in ['journey.js', 'fuel.js', 'routes.js', 'stations.js', 'archive.js', 'weather.js', 'service.js'])
if output.suffix == '.mjs':
    entrypoint = '\nexport { createSyncService, ofpKey, preparationItem };\n'
else:
    entrypoint = (sync / 'worker.js').read_text()
output.write_text(service + '\n' + entrypoint)
