"""Build distributable ZIPs from tracked application files; exclude reference data."""
from pathlib import Path
import hashlib
import json
import re
import shutil
import subprocess
import zipfile

root = Path(__file__).resolve().parent.parent
version = json.loads((root / 'extension/manifest.json').read_text())['version']
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    raise ValueError('Invalid release version')
setup = root / 'dist/GDH_Search_Setup'
if setup.exists():
    shutil.rmtree(setup)
subprocess.run(['node', 'scripts/build-setup.cjs'], cwd=root, check=True)
out = root / 'dist/release'
if out.exists():
    shutil.rmtree(out)
out.mkdir(parents=True)
package = out / f'GDH_Search_Setup_v{version}.zip'
with zipfile.ZipFile(package, 'w', zipfile.ZIP_DEFLATED) as archive:
    for item in sorted(setup.rglob('*')):
        if item.is_file():
            archive.write(item, 'GDH_Search_Setup/' + item.relative_to(setup).as_posix())
with zipfile.ZipFile(package) as archive:
    assert archive.testzip() is None
    assert all(not name.endswith('.csv') and '/reference/' not in name for name in archive.namelist())
    assert json.loads(re.sub(r'//[^\r\n]*', '', archive.read('GDH_Search_Setup/GDH_Search_Extension/gdh-config.jsonc').decode('utf-8'))) == {'role':1,'environment':'production','developmentMode':False}
sha256 = hashlib.sha256(package.read_bytes()).hexdigest()
channels = {
    'gdh-release.json': 'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',
    'gdh-release-development.json': 'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',
    'gdh-release-personal.json': 'https://github.com/yoshidak1121-cmd/GDH_search/releases/' + f'download/v{version}/'
}
for metadata, prefix in channels.items():
    info = {'tag_name': 'v' + version, 'draft': False, 'prerelease': False,
            'assets': [{'name': package.name, 'browser_download_url': prefix + package.name, 'sha256': sha256}]}
    (out / metadata).write_text(json.dumps(info) + '\n')
assert {p.name for p in out.iterdir()} == set(channels) | {package.name}
print(package.name, package.stat().st_size)
