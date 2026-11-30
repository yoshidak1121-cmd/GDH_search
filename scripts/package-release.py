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
    for source in sorted(setup.rglob('*')):
        if source.is_file():
            archive.write(source, 'GDH_Search_Setup/' + str(source.relative_to(setup)))
with zipfile.ZipFile(package) as archive:
    assert archive.testzip() is None
    assert all(not name.endswith('.csv') and '/reference/' not in name for name in archive.namelist())
release_info = {'tag_name': 'v' + version, 'draft': False, 'prerelease': False,
                'assets': [{'name': package.name,
                            'browser_download_url': 'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/' + package.name,
                            'sha256': hashlib.sha256(package.read_bytes()).hexdigest()}]}
(out / 'gdh-release.json').write_text(json.dumps(release_info) + '\n')
assert {p.name for p in out.iterdir()} == {package.name, 'gdh-release.json'}
print(package.name, package.stat().st_size)
