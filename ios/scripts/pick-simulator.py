"""Найменший або найбільший iPhone із найновішою iOS серед симуляторів."""
import json, re, subprocess, sys

data = json.loads(subprocess.check_output(['xcrun', 'simctl', 'list', 'devices', 'available', '-j']))['devices']
# Бувають ще збірки iOS для однієї моделі (iOS-27-1-iPhone19…): вони не для всіх, тож їх минаємо.
runtimes = sorted((r for r in data if re.search(r'\.iOS(-\d+)+$', r) and any('iPhone' in d['name'] for d in data[r])), key=lambda r: [int(x) for x in re.findall(r'\d+', r.split('.iOS')[1])])
print('iOS:', runtimes, file=sys.stderr)
runtime = runtimes[-1]
phones = [d for d in data[runtime] if 'iPhone' in d['name']]
print('Є:', [d['name'] for d in phones], file=sys.stderr)
small = sys.argv[1] == 'small'
want = ['SE', '17e', '16e', '18e'] if small else ['Pro Max', 'Plus']
hit = next((d for w in want for d in phones if w in d['name']), phones[0])
if small and 'SE' not in hit['name']:
    # Найменший екран, який ще продається, — iPhone SE; якщо його нема серед готових, створюємо.
    made = subprocess.run(['xcrun', 'simctl', 'create', 'Малий', 'com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation', runtime], capture_output=True, text=True)
    if made.returncode == 0:
        hit = {'udid': made.stdout.strip(), 'name': 'iPhone SE (3)'}
print(f"udid={hit['udid']}")
print(f"name={hit['name']}")
