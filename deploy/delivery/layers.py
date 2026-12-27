"""Content-addressed cache of the final-stage base layers. No network or registry credentials."""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile

BLOB = r'blobs/sha256/([0-9a-f]{64})'


def verify(name, value):
    match = re.fullmatch(BLOB, name)
    if not match or hashlib.sha256(value).hexdigest() != match[1]:
        raise ValueError("bad layer digest")
    return match[1]


def cache(root, role, ref):
    if not re.fullmatch(r'[\w./-]+@sha256:[a-f0-9]{64}', ref) or role not in ('web','query'):
        raise ValueError('pinned reference required')
    root.mkdir(exist_ok=True, mode=0o700)
    seen = set()
    with subprocess.Popen(['docker','image','save',ref], stdout=subprocess.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout,mode='r|') as source:
            for f in source:
                if f.name == 'manifest.json':
                    layers = json.load(source.extractfile(f))[0]['Layers']
                if re.fullmatch(BLOB,f.name):
                    value = source.extractfile(f).read()
                    key = verify(f.name,value)
                    (root/key).write_bytes(value)
                    seen.add(f.name)
        proc.stdout.read()
        if proc.wait() or not layers or not set(layers) <= seen:
            raise ValueError('incomplete base')
    (root/(role+'.json')).write_text(json.dumps(layers))
    print('cached', role, len(layers), 'layers')


def restore(root, role, archive, target, tag):
    # Rebuild the tar stream, never extract files to host paths. Validate metadata before Docker sees it.
    layers = json.loads((root/(role+'.json')).read_text())
    seen, total, manifest, index = set(), 0, None, None
    with tarfile.open(archive,'r|gz') as source, tarfile.open(target,'w') as out:
        for item in source:
            if item.isdir():
                continue
            name = item.name
            total += item.size
            if (not item.isfile() or name in seen or total > 64*1024**2 or len(seen) >= 256
                    or not (name in ('manifest.json', 'index.json', 'oci-layout') or re.fullmatch(BLOB,name))):
                raise ValueError('unexpected archive member')
            data = source.extractfile(item).read()
            if name == 'manifest.json':
                manifest = json.loads(data)
            elif name == 'index.json':
                index = json.loads(data)
            elif name.startswith('blobs/'):
                verify(name,data)
            entry = tarfile.TarInfo(name)
            entry.size = len(data)
            out.addfile(entry,io.BytesIO(data))
            seen.add(name)
        if not manifest or len(manifest) != 1 or manifest[0]['RepoTags'] != [tag] or not index:
            raise ValueError('unexpected repository')
        if len(index['manifests']) != 1 or index['manifests'][0].get('annotations',{}).get('io.containerd.image.name') != tag:
            raise ValueError('unexpected OCI name')
        if manifest[0]['Layers'][:len(layers)] != layers or manifest[0]['Config'] not in seen:
            raise ValueError('unexpected base or config')
        for name in layers:
            if name in seen:
                continue
            value = (root/name.split('/')[-1]).read_bytes()
            verify(name,value)
            item = tarfile.TarInfo(name)
            item.size = len(value)
            out.addfile(item,io.BytesIO(value))
            seen.add(name)
        if not set(manifest[0]['Layers']) <= seen:
            raise ValueError('missing layer')


if __name__ == '__main__':
    cache(Path('/data/glance/delivery/layers'),*sys.argv[1:])
