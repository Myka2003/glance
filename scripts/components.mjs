// A package has one fixed layout. No component-specific rewrites or code execution.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFile(join(root, path), 'utf8');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const scopes = ['public', 'private'];
const parts = ['template.txt', 'style.css', 'view.mjs'];

export function registry(manifest) {
  const entries = new Map();
  for (const [scope, group] of Object.entries(manifest)) {
    if (!scopes.includes(scope)) throw Error(`Unknown visibility: ${scope}`);
    for (const [name, repo] of Object.entries(group)) {
      if (
        !/^[a-z][a-z0-9-]*$/.test(name) ||
        entries.has(name) ||
        !/^Myka2003\/[a-z0-9-]+$/.test(repo)
      )
        throw Error(`Invalid package: ${name}`);
      entries.set(name, { scope, repo });
    }
  }
  return entries;
}

export function validate(name, files) {
  const template = files['template.txt'];
  if (!template?.trim() || !files['style.css']?.trim()) throw Error(`${name}: incomplete package`);
  if (/\$\{|\$include|!include|rawSql:|<script\b/i.test(template))
    throw Error(`${name}: only presentation files allowed`);
  const type = template.match(/<lifelog-visual data-type="([a-z0-9-]+)"/)?.[1];
  if (type !== (files['view.mjs'] ? name : undefined)) throw Error(`${name}: invalid view binding`);
}

async function fromGit(repo, revision) {
  const dir = join(process.env.COMPONENT_SOURCE_DIR || resolve(root, '..'), repo.split('/')[1]);
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  const ref = git('rev-parse', '--verify', `${revision}^{commit}`).trim();
  const present = git('ls-tree', '--name-only', `${ref}:component`).trim().split('\n');
  const files = {};
  for (const part of parts)
    if (present.includes(part)) files[part] = git('show', `${ref}:component/${part}`);
  return { ref, files };
}
async function fromGitHub(pin) {
  const files = {};
  for (const part of parts)
    if (pin.files[part]) {
      const url = `https://raw.githubusercontent.com/${pin.repo}/${pin.ref}/component/${part}`;
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error(`${pin.repo}/${part}: ${response.status}`);
      files[part] = await response.text();
    }
  return { ref: pin.ref, files };
}
function hashes(files) {
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, digest(v)]));
}
export function verify(pin, files) {
  if (
    !/^[a-f0-9]{40}$/.test(pin.ref) ||
    JSON.stringify(hashes(files)) !== JSON.stringify(pin.files)
  )
    throw Error(`${pin.repo}: lock mismatch`);
}

async function inputs(entries, lock, refresh, remote) {
  const all = new Map();
  for (const [name, { repo, scope }] of entries) {
    const update = refresh.includes(name);
    const pin = lock[name];
    if (!update && (pin?.repo !== repo || pin.scope !== scope || !/^[a-f0-9]{40}$/.test(pin.ref)))
      throw Error(`Pin ${name} first`);
    const { ref, files } = remote
      ? await fromGitHub(pin)
      : await fromGit(repo, update ? 'HEAD' : pin.ref);
    validate(name, files);
    if (update) lock[name] = { repo, scope, ref, files: hashes(files) };
    else verify(pin, files);
    all.set(name, { scope, files });
  }
  return all;
}

// Each profile gets one stylesheet. Only public directories enter the web image.
function assemble(packages, base) {
  const out = {},
    styles = { public: [base], private: [base] };
  for (const [name, { scope, files }] of packages) {
    const template = files['template.txt'];
    out[`config/components/${scope}/${name}.txt`] = template.replace(
      '<lifelog-visual ',
      `<lifelog-visual data-scope="${scope}" `,
    );
    if (files['view.mjs']) out[`config/assets/visuals/${scope}/${name}.mjs`] = files['view.mjs'];
    const css = `/* component: ${name} */\n${files['style.css']}`;
    styles.private.push(css);
    if (scope === 'public') styles.public.push(css);
  }
  out['config/assets/app.css'] = styles.public.join('\n');
  out['config/assets/local.css'] = styles.private.join('\n');
  return out;
}
async function replace(path, text) {
  const dst = join(root, path),
    temp = `${dst}.${process.pid}.tmp`;
  await mkdir(dirname(dst), { recursive: true });
  await writeFile(temp, text, { flag: 'wx' });
  await rename(temp, dst);
}
async function main([mode, ...names]) {
  if (!['--pin', '--check', '--sync', '--verify-upstream'].includes(mode))
    throw Error('Use --pin <names...>, --check, --sync or --verify-upstream');
  const entries = registry(JSON.parse(await read('components.json')));
  if ((mode === '--pin') !== Boolean(names.length) || names.some((n) => !entries.has(n)))
    throw Error('Only --pin takes explicit package names');
  const lock = JSON.parse(await read('components.lock.json'));
  if (mode === '--check') {
    // Check offline even on a runner without access to the component repositories.
    const files = Object.keys(lock.outputs);
    if (
      !files.every(
        (f) => /^config\/(?:components|assets)\/[a-z0-9./-]+$/.test(f) && !f.includes('..'),
      )
    )
      throw Error('Invalid output path');
    for (const f of files)
      if (digest(await read(f)) !== lock.outputs[f]) throw Error(`Snapshot drift: ${f}`);
    if (
      lock.inputs !==
      digest(
        (await read('components.json')) +
          (await read('styles/site.css')) +
          JSON.stringify(lock.packages),
      )
    )
      throw Error('Manifest, lock or base CSS changed; reassemble');
    for (const scope of scopes) {
      for (const dir of [`config/components/${scope}`, `config/assets/visuals/${scope}`]) {
        // Git does not retain empty directories when a visibility group has no packages.
        const filesOnDisk = await readdir(join(root, dir)).catch(error => {
          if (error.code === 'ENOENT' && !files.some(file => file.startsWith(dir + '/'))) return [];
          throw error;
        });
        for (const file of filesOnDisk)
          if (!files.includes(`${dir}/${file}`)) throw Error(`Unmanaged artifact: ${dir}/${file}`);
      }
    }
    console.log(`Verified ${entries.size} packages, ${files.length} artifacts`);
    return;
  }
  const pins = Object.fromEntries([...entries.keys()].map((k) => [k, lock.packages?.[k]]));
  const remote =
    mode === '--verify-upstream' || (mode === '--sync' && !process.env.COMPONENT_SOURCE_DIR);
  const packages = await inputs(entries, pins, names, remote);
  const outputs = assemble(packages, await read('styles/site.css'));
  const next = {
    version: 1,
    packages: pins,
    inputs: digest(
      (await read('components.json')) + (await read('styles/site.css')) + JSON.stringify(pins),
    ),
    outputs: hashes(outputs),
  };
  if (mode === '--verify-upstream') {
    if (JSON.stringify(next) !== JSON.stringify(lock))
      throw Error('Upstream assembly differs from lock');
    return;
  }
  for (const [path, text] of Object.entries(outputs)) await replace(path, text);
  await replace('components.lock.json', JSON.stringify(next, null, 2) + '\n');
  console.log(`Assembled ${packages.size} packages`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await main(process.argv.slice(2));
