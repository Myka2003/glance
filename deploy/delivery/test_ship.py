import hashlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch, call
import ship


class Delivery(unittest.TestCase):
    def test_health_is_public_only_through_chart_projections(self):
        state = {'web': {'image':ship.PRE_ARCHIVE_WEB}}
        sample = (b'lifelog-act-cell lifelog-act-sig ' +
                  b' '.join(b'data-type="'+name+b'"' for name in (b'heatmap', b'detail', b'line', b'stack')))
        for bad in (b'', b'widget-error', b'data-values="[]"', b'location_name', b'Bearer ', b'rawSql'):
            with patch.object(ship, 'get', return_value=sample+bad):
                if bad:
                    with self.assertRaises(ValueError):
                        ship.sports_probe(18086, state)
                else:
                    ship.sports_probe(18086, state)
        with patch.object(ship, 'get') as fetch:
            ship.sports_probe(18085, {'web': {'image':ship.PRE_SPORTS_WEB}})
            self.assertEqual([c.args[-1] for c in fetch.call_args_list], [404,404])

    def test_pre_insights_engineering_and_basic_projection(self):
        sample = (b'data-type="heatmap" data-values="[[&#34;2026-01-01&#34;],[0],[3],[2],[2],[&#34;&#34;]]" '
                  b'data-activity-year="2026"')
        for bad in (b'',b'widget-error',b'rawSql',b'repository_id',b'is_private',b'Bearer '):
            with patch.object(ship, 'get', return_value=sample+bad):
                if bad:
                    with self.assertRaises(ValueError):
                        ship.engineering_probe(18086, {'web':{'image':ship.PRE_INSIGHTS_WEB}})
                else:
                    ship.engineering_probe(18086, {'web':{'image':ship.PRE_INSIGHTS_WEB}})
        with patch.object(ship,'get') as fetch:
            ship.engineering_probe(18085,{'web':{'image':ship.PRE_ENGINEERING_WEB}})
            self.assertEqual([c.args[-1] for c in fetch.call_args_list], [404,404])

    def test_new_heatmap_rejects_old_row_and_requires_whole_repos(self):
        sample = (b'data-type="heatmap" data-values="[[&#34;2026-01-01&#34;],[0],[3],[2],[2],[&#34;&#34;]]" '
                  b'data-type="distribution" data-values="[[&#34;CSS&#34;],[2],[&#34;?library=1&amp;a=1&#34;],[1]]" '
                  b'data-type="ranking" data-values="[[1],[2],[3],[4]]" '
                  b'data-type="collection" data-values="[[&#34;engineering&#34;],[{&#34;tabs&#34;:[{&#34;id&#34;:&#34;repository&#34;,&#34;total&#34;:2}]}]]"')
        for html in (sample,sample+b'data-activity-year=',sample+b'account_id',sample.replace(b'CSS&#34;],[2]',b'CSS&#34;],[1]')):
            with patch.object(ship, 'get', return_value=html):
                if html == sample:
                    ship.engineering_probe(18086, {'web':{'image':'new'}})
                else:
                    with self.assertRaises(ValueError):
                        ship.engineering_probe(18086, {'web':{'image':'new'}})

    def test_archive_probe_requires_real_preview_not_private_fields(self):
        html = (b'data-type="collection" data-layout="track" '
                b'data-values="[[&#34;sport&#34;],[{&#34;total&#34;:1,&#34;tabs&#34;:[{&#34;items&#34;:[{}]}]}]]"')
        ship.archive_probe(html, 'sport')
        for broken in (html+b'widget-error',html+b'session_id',b'',html.replace(b'1,',b'0,')):
            with self.assertRaises(ValueError):
                ship.archive_probe(broken, 'sport')

    def test_stream_is_bounded_and_exact(self):
        data = b'candidate'
        header = f"23 1 {'a'*40} {hashlib.sha256(data).hexdigest()} 9\n".encode()
        for n, body in enumerate([header+data, header+data+b'!', header+data[:-1],
                                  header+b'changed!!', header.replace(b' 9\n', b' 999999999\n'),
                                  b'../query\n', header[:20]]):
            with TemporaryDirectory() as tmp:
                args = io.BytesIO(body), Path(tmp)/'image'
                if not n:
                    self.assertEqual(ship.receive(*args)[:2], ('23','1'))
                else:
                    with self.assertRaises(ValueError):
                        ship.receive(*args)

    def test_only_verified_main_and_live_matching_digest(self):
        run = dict(event='push', head_branch='main', head_sha='sha', status='in_progress',
                   head_repository=dict(full_name='Myka2003/glance'), run_attempt=1,
                   path='.github/workflows/image.yml')
        jobs = dict(jobs=[dict(name='verify', conclusion='success'),
                          dict(name='deliver-sum', status='in_progress')])
        for change, digest, tip in [({},'sum','sha'), ({'head_branch':'fork'},'sum','sha'),
                                    ({'event':'pull_request'},'sum','sha'), ({'run_attempt':2},'sum','sha'),
                                    ({'path':'other'},'sum','sha'), ({},'other','sha'), ({},'sum','later')]:
            with patch.object(ship,'api',side_effect=[{**run,**change},jobs,dict(object=dict(sha=tip))]):
                if change or digest!='sum' or tip!='sha':
                    with self.assertRaises(ValueError):
                        ship.trusted('web','1','1','sha',digest)
                else:
                    ship.trusted('web','1','1','sha',digest)

    def test_candidate_failure_restores_previous_before_success_can_be_reported(self):
        with patch.object(ship,'platform') as activate, patch.object(ship,'running',return_value=True), \
             patch.object(ship,'write_state') as save, patch.object(ship,'report'), \
             patch.object(ship,'wait_ready',side_effect=[RuntimeError('probe'),None]) as wait:
            history = {'current': 'old'}
            with self.assertRaisesRegex(RuntimeError, 'probe'):
                ship.deploy(history,'new')
            self.assertEqual(activate.call_args_list, [call('old'),call('old','new'),call('new','old')])
            self.assertEqual(wait.call_args_list,[call('new'),call('old')])
            save.assert_called_with(history)

    def test_created_container_without_health_waits_instead_of_rollback(self):
        with TemporaryDirectory() as tmp, patch.object(ship, 'ROOT', Path(tmp)):
            (Path(tmp)/'uuid').write_text('test')
            state = {name:{'image':name} for name in ship.REPOS}
            with patch.object(ship,'run',return_value='[{"Config":{"Image":"web"},"State":{"Status":"created"}},{}]'):
                self.assertFalse(ship.running(state))

    def test_role_and_digest_only(self):
        with TemporaryDirectory() as tmp, patch.object(ship, 'ROOT', Path(tmp)):
            state = {k:{'image':'localhost/glance-'+k+'@sha256:'+'a'*64} for k in ship.REPOS}
            template = '\n'.join(v['image'] for v in state.values())
            (Path(tmp)/'base.yaml').write_text(template)
            self.assertEqual(ship.compose(state), template)
            state['web']['image'] = state['query']['image']
            with self.assertRaises(ValueError):
                ship.compose(state)


if __name__ == '__main__':
    unittest.main()
