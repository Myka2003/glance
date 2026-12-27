// Adapt the portable Compose spec for a private, preloaded, air-gapped candidate.
// Inputs are image references only; secrets are separately mounted at runtime.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { parse, stringify }=createRequire(import.meta.url)('yaml');
const source=readFileSync(new URL('../compose.yaml', import.meta.url),'utf8');
const spec=parse(source);
const [web,query,...extra]=readFileSync(process.argv[2],'utf8').trim().split('\n');
if (extra.length || !/^localhost\/glance-web@sha256:[a-f0-9]{64}$/.test(web) || !/^localhost\/glance-query@sha256:[a-f0-9]{64}$/.test(query)) throw Error('Wrong image pair');
for(const [name,ref] of [['web',web],['query',query]]) {
  const service=spec.services[name];
  service.image=ref;
  service.pull_policy='never';
  for(const k of ['DATABASE_URL','QUERY_TOKEN','LIFELOG_QUERY_TOKEN']) delete service.environment[k];
  service.volumes=[`/data/glance/runtime/${name}:/run/glance:ro`];
  service.entrypoint=['/bin/sh','/run/glance/launch.sh'];
  const health=name==='web'?'http://127.0.0.1:8080/api/healthz':'http://127.0.0.1:18083/api/health';
  service.healthcheck={test:['CMD','wget','-q','-O','/dev/null',health],interval:'60s',timeout:'3s',start_period:'12s',retries:3};
}
if (process.argv.includes('--preload')) {
  const q=spec.services.query;
  q.environment.PUBLIC_PRELOAD_FILE='/run/glance/public.json';
  q.environment.PUBLIC_REFRESH_SECONDS='3600';
  q.healthcheck.test[5]='http://127.0.0.1:18083/api/ready';
  q.healthcheck.start_period='3m';
}
const release = process.argv.find(a=>a.startsWith('--covers='));
if (release) {
  const id=release.slice('--covers='.length);
  if(!/^[0-9a-f]{16}$/.test(id) || !process.argv.includes('--preload')) throw Error('Expected cover release and preload');
  const root='/data/glance/assets/'+id;
  spec.services.web.volumes.push(root+'/release:/app/config/assets/covers:ro');
  spec.services.query.volumes.push(root+'/assets.json:/run/public-assets.json:ro');
  spec.services.query.environment.PUBLIC_ASSET_MAP='/run/public-assets.json';
  spec.services.query.environment.PUBLIC_ASSET_FIELDS='cov,c0,c1,c2,c3,c4';
}
spec.services.web.ports=['127.0.0.1:18085:8080'];
const output=stringify(spec,{lineWidth:0});
if(output.includes('${')||output.includes('DATABASE_URL')||output.includes('QUERY_TOKEN'))throw Error('Unresolved runtime settings');
process.stdout.write(output);
