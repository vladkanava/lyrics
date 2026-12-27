"""Друкує зменшені знімки екрана в журнал, щоб переглянути їх без завантаження архіву."""
import base64, json, pathlib, subprocess, sys

out = pathlib.Path(sys.argv[1])
names = {}
manifest = out / 'shots' / 'manifest.json'
if manifest.exists():
    for test in json.loads(manifest.read_text()):
        for a in test.get('attachments', []):
            names[a['exportedFileName']] = a.get('suggestedHumanReadableName', a['exportedFileName'])
for f in sorted(out.rglob('*')):
    if f.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.heic'):
        continue
    small = pathlib.Path('/tmp') / (f.stem + '.jpg')
    subprocess.run(['sips', '-Z', '900', '-s', 'format', 'jpeg', '-s', 'formatOptions', '55', str(f), '--out', str(small)], capture_output=True)
    if small.exists():
        print('SHOT', names.get(f.name, f.name).replace(' ', '_'), base64.b64encode(small.read_bytes()).decode())
