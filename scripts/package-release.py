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
internal_base = 'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/'
github_base = 'https://github.com/yoshidak1121-cmd/GDH_search/releases/'
personal_metadata = github_base + 'latest/download/gdh-release-personal.json'
personal_prefix = github_base + f'download/v{version}/'

def package_channel(source, name, metadata, prefix, channel):
    package = out / name
    with zipfile.ZipFile(package, 'w', zipfile.ZIP_DEFLATED) as archive:
        for item in sorted(source.rglob('*')):
            if item.is_file():
                archive.write(item, 'GDH_Search_Setup/' + item.relative_to(source).as_posix())
    with zipfile.ZipFile(package) as archive:
        assert archive.testzip() is None
        assert all(not name.endswith('.csv') and '/reference/' not in name for name in archive.namelist())
    info = {'tag_name': 'v' + version, 'draft': False, 'prerelease': False,
            'assets': [{'name': package.name, 'browser_download_url': prefix + package.name,
                        'sha256': hashlib.sha256(package.read_bytes()).hexdigest()}]}
    (out / metadata).write_text(json.dumps(info) + '\n')
    print(channel, package.name, package.stat().st_size)

package_channel(setup, f'GDH_Search_Setup_v{version}.zip', 'gdh-release.json', internal_base, 'internal')

# Personal build: same application and installer, separate pinned update sources.
personal = root / 'dist/GDH_Search_Personal'
if personal.exists():
    shutil.rmtree(personal)
shutil.copytree(setup, personal)
ext = personal / 'GDH_Search_Extension'

def replace(path, old, new):
    value = path.read_text(encoding='utf-8')
    if value.count(old) != 1:
        raise ValueError(f'Expected exactly one channel marker: {path.name}: {old}')
    path.write_text(value.replace(old, new), encoding='utf-8')

replace(ext / 'update-ui.js', internal_base + 'gdh-release.json', personal_metadata)
replace(ext / 'update-ui.js', "const prefix='" + internal_base + "';", "const prefix='" + github_base + "download/'+release.tag_name+'/';")
replace(ext / 'update-ui.js', "'GDH_Search_Setup_v'+latest", "'GDH_Search_Setup_Personal_v'+latest")
# Cache keys must not cross channels after manual installation.
p = ext / 'update-ui.js'
p.write_text(p.read_text().replace('gdhInternalReleaseInfo', 'gdhPersonalReleaseInfo'), encoding='utf-8')
replace(ext / 'update.html', internal_base + 'gdh-release.json', personal_metadata)
replace(ext / 'update-guide.js', internal_base + 'gdh-release.json', personal_metadata)
replace(ext / 'update-guide.js', "redirect:'error'", "redirect:'follow'")
replace(ext / 'update-guide.js', "'GDH_Search_Setup_'+j.tag_name", "'GDH_Search_Setup_Personal_'+j.tag_name")
replace(ext / 'update-guide.js', "'" + internal_base + "'+name", "'" + github_base + "download/'+j.tag_name+'/'+name")
replace(ext / 'update-guide.js', "社内Webから更新ファイルを取得できません。','Cannot obtain the internal update package.", "GitHubから更新ファイルを取得できません。','Cannot obtain the GitHub update package.")
replace(personal / 'Update.ps1', internal_base + 'gdh-release.json', personal_metadata)
replace(personal / 'Update.ps1', "'"+internal_base+"'", '"'+github_base+'download/$tag/"')
replace(personal / 'Update.ps1', 'GDH_Search_Setup_v$version.zip', 'GDH_Search_Setup_Personal_v$version.zip')
manifest_path = ext / 'manifest.json'
manifest = json.loads(manifest_path.read_text())
manifest['host_permissions'] += [github_base + '*', 'https://release-assets.githubusercontent.com/*']
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
for filename in ['README_ja.txt', 'README_en.txt']:
    p = personal / filename
    p.write_text(p.read_text(encoding='utf-8').replace(internal_base + 'gdh-release.json', personal_metadata).replace('社内Web', 'GitHub').replace('internal GDH web server', 'GitHub').replace('pinned internal GDH update server', 'pinned GitHub release'), encoding='utf-8')
package_channel(personal, f'GDH_Search_Setup_Personal_v{version}.zip', 'gdh-release-personal.json', personal_prefix, 'personal')

assert {p.name for p in out.iterdir()} == {
    f'GDH_Search_Setup_v{version}.zip', 'gdh-release.json',
    f'GDH_Search_Setup_Personal_v{version}.zip', 'gdh-release-personal.json'}
for metadata in ['gdh-release.json', 'gdh-release-personal.json']:
    a = json.loads((out / metadata).read_text())['assets'][0]
    assert hashlib.sha256((out / a['name']).read_bytes()).hexdigest() == a['sha256']
