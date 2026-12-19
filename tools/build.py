#!/usr/bin/env python3
"""Build the plugin: its ZIP, the ZIP's checksum and the release manifest, all in dist/."""
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = 'kiosk-satellite-plugin.json'


def main():
    manifest = json.loads((ROOT / MANIFEST).read_text(encoding='utf-8'))
    assets = sorted(path.relative_to(ROOT).as_posix() for path in (ROOT / 'assets').rglob('*') if path.is_file())
    dist = ROOT / 'dist'
    shutil.rmtree(dist, ignore_errors=True)
    dist.mkdir()
    package = dist / f'{manifest["id"]}-{manifest["version"]}.zip'
    with zipfile.ZipFile(package, 'w') as archive:
        for name in (MANIFEST, 'LICENSE', *assets):
            # A fixed time and mode, so the same files always give the same checksum.
            info = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, (ROOT / name).read_bytes())
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    package.with_suffix('.zip.sha256').write_text(f'{digest}  {package.name}\n', encoding='utf-8', newline='\n')
    shutil.copyfile(ROOT / MANIFEST, dist / MANIFEST)
    print(f'Package: {package}\nSHA-256: {digest}')


if __name__ == '__main__':
    main()
