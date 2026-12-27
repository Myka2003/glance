import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from layers import restore


def blob(data):
    return "blobs/sha256/" + hashlib.sha256(data).hexdigest()


class LayerTest(unittest.TestCase):
    def test_verified_base_only_and_missing_modified_or_unexpected_inputs(self):
        tag = 'localhost/glance-web:gh-abc'
        layers = [blob(b'base'),blob(b'app')]
        members = {
            'manifest.json':json.dumps([{'RepoTags':[tag],'Layers':layers,'Config':blob(b'config')}]).encode(),
            'index.json':json.dumps({'manifests':[{'annotations':{'io.containerd.image.name':tag}}]}).encode(),
            layers[1]:b'app',blob(b'config'):b'config',
        }
        for scenario in ['success','corrupt','missing','badtag','unexpected','digest']:
            with self.subTest(case=scenario), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                (root/'web.json').write_text(json.dumps(layers[:1]))
                (root/Path(layers[0]).name).write_bytes(b'wrong' if scenario=='corrupt' else b'base')
                archive, output = root/'source.gz', root/'out.tar'
                content = dict(members)
                if scenario=='missing':
                    content.pop(layers[1])
                if scenario=='unexpected':
                    content['../unused'] = b'x'
                if scenario=='digest':
                    content[layers[1]] = b'different'
                with tarfile.open(archive,'w:gz') as out:
                    for name,data in content.items():
                        item=tarfile.TarInfo(name)
                        item.size=len(data)
                        out.addfile(item,io.BytesIO(data))
                if scenario!='success':
                    with self.assertRaises(ValueError):
                        restore(root,'web',archive,output,'other' if scenario=='badtag' else tag)
                else:
                    restore(root,'web',archive,output,tag)
                    with tarfile.open(output) as t:
                        self.assertEqual([t.extractfile(k).read() for k in layers],[b'base',b'app'])
