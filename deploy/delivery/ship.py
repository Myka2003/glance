"""Host-owned, socket-activated delivery. Never execute source or Compose sent by CI on the host."""
from contextlib import contextmanager
import fcntl
from html import unescape
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.error

ROOT = Path("/data/glance/delivery")
REPOS = {"web": "Myka2003/glance", "query": "Myka2003/lifelog-query"}
REF = r"localhost/glance-(web|query)@sha256:[0-9a-f]{64}"
HEADER = rb"([1-9][0-9]{0,14}) ([1-9][0-9]{0,4}) ([0-9a-f]{40}) ([0-9a-f]{64}) ([1-9][0-9]{0,8})\n"
GITHUB = "https://api.github.com/repos/"
MAX = 8 * 1024 * 1024
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def report(message):
    print(message, file=sys.stderr, flush=True)
    try:
        print(message, flush=True)
    except BrokenPipeError:
        pass  # A lost SSH connection must not abort a cutover.


def run(*args, data=None, timeout=35):
    result = subprocess.run(args, input=data if data is not None else b"", capture_output=True,
                            timeout=timeout, check=False)
    require(result.returncode == 0, args[0] + " failed")
    return result.stdout.decode().strip()


def api(role, path):
    url = GITHUB + REPOS[role] + "/" + path
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Glance-release/1", "Cache-Control": "no-cache"})
            with HTTP.open(req, timeout=10) as res:
                require(res.url == url, "redirect")
                return json.load(res)
        except (OSError, json.JSONDecodeError):
            if i == 2:
                raise
            time.sleep(2 + i)


def current(role, sha):
    require(api(role, "git/ref/heads/main")["object"]["sha"] == sha, "not current main")


def trusted(role, run_id, attempt, sha, digest):
    path = "actions/runs/" + run_id
    meta = api(role, path)
    require(meta["event"] in ("push", "workflow_dispatch") and meta["head_branch"] == "main"
            and meta["head_sha"] == sha and meta["head_repository"]["full_name"] == REPOS[role]
            and meta["path"] == ".github/workflows/image.yml" and meta["status"] == "in_progress"
            and str(meta["run_attempt"]) == attempt, "untrusted workflow")
    jobs = api(role, path + "/attempts/" + attempt + "/jobs")["jobs"]
    require(any(j["name"] == "verify" and j["conclusion"] == "success" for j in jobs), "missing verification")
    require(any(j["name"] == "deliver-" + digest and j["status"] == "in_progress" for j in jobs),
            "archive not bound to live delivery job")
    current(role, sha)


def receive(stream, path):
    match = re.fullmatch(HEADER, stream.readline(200))
    require(match, "invalid header")
    run_id, attempt, sha, digest, size = [s.decode("ascii") for s in match.groups()]
    left = int(size)
    require(left <= MAX, "too large")
    check = hashlib.sha256()
    with path.open("xb") as out:
        while left:
            chunk = stream.read(min(left, 65536))
            require(chunk, "short stream")
            left -= len(chunk)
            check.update(chunk)
            out.write(chunk)
    require(not stream.read(1) and check.hexdigest() == digest, "archive mismatch")
    return run_id, attempt, sha, digest


def import_image(role, sha, archive):
    tag = "localhost/glance-" + role + ":gh-" + sha
    # Isolated Python omits the script directory from its import path.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import layers
    restored = archive.with_suffix(".oci")
    layers.restore(ROOT / "layers", role, archive, restored, tag)
    run("docker", "image", "load", "-q", "-i", str(restored), timeout=120)
    image = json.loads(run("docker", "image", "inspect", tag))[0]
    require(image["Os"] == "linux" and image["Architecture"] == "amd64"
            and image["Config"]["User"] == {"web": "65532:65532", "query": "node"}[role], "image identity")
    refs = [r for r in image["RepoDigests"] if re.fullmatch(REF, r) and r.startswith(tag.split(":")[0] + "@")]
    require(len(refs) == 1, "no unambiguous digest")
    return refs[0]


def compose(state):
    template = (ROOT / "base.yaml").read_text()
    require(len(re.findall(REF, template)) == 2, "invalid template")
    for role in REPOS:
        ref = state[role]["image"]
        require(re.fullmatch(REF, ref) and ref.startswith("localhost/glance-" + role + "@"), "bad pair")
    return re.sub(REF, lambda m: state[m[1]]["image"], template)


def platform(before, after=None):
    body = {"uuid": (ROOT / "uuid").read_text().strip(),
            "expected": hashlib.sha256(compose(before).encode()).hexdigest()}
    if after:
        body["next"] = compose(after)
    php = Path(__file__).with_name("activate.php").read_text().removeprefix("<?php")
    out = run("docker", "exec", "-i", "coolify", "php", "-r", php,
              data=json.dumps(body).encode(), timeout=75)
    require(out == "OK", "platform refused")


def get(port, path, status=200):
    url = "http://127.0.0.1:" + str(port) + path
    try:
        with HTTP.open(url, timeout=12) as res:
            require(res.status == status and res.url == url, "unexpected response")
            return res.read(2 * 1024 * 1024)
    except urllib.error.HTTPError as e:
        require(e.code == status, "unexpected HTTP status")
        return b""


# Rollback to the last pre-sports web image must retain its original 404 contract.
PRE_SPORTS_WEB = 'localhost/glance-web@sha256:04a09b434901a19dd94606ab8ee323e81763c2179c869674eaf27f86c9fc602f'


PRE_ARCHIVE_WEB = 'localhost/glance-web@sha256:e5f41b53bb50b2b09f27727bb9ca6171e4f5bc415ab4b272cc4ea62c3710f8c7'


PRE_INSIGHTS_WEB = 'localhost/glance-web@sha256:1b74d665a9c237c012af6fa8f9c9aa506f26065ae05fc22fddc68258aac53425'


def has_insights(state):
    return has_archive(state) and state['web']['image'] != PRE_INSIGHTS_WEB


def has_archive(state):
    return state['web']['image'] not in (PRE_SPORTS_WEB, PRE_ENGINEERING_WEB, PRE_ARCHIVE_WEB)


def archive_probe(html, domain):
    match = re.search(rb'data-type="collection"[^>]+data-values="([^"]+)"', html)
    blocked = [b'widget-error', b'rawSql', b'Bearer ', b'repository_id', b'is_private', b'location_name',
               b'raw.external_event', b'engineering.repository', b'account_id', b'session_id', b'latitude', b'longitude']
    require(match and not any(k in html for k in blocked), 'archive preview unavailable')
    [name], [model] = json.loads(unescape(match[1].decode()))
    require(name == domain and model['total'] > 0 and model['tabs'][0]['items'], 'empty archive')


def summary_probe(html, domain):
    def values(name):
        match = re.search(b'data-type="'+name+b'"[^>]+?data-values="([^"]+)"', html)
        require(match, 'missing summary visual')
        return json.loads(unescape(match[1].decode()))
    labels, counts, links, colors = values(b'distribution')
    require(labels and len(set(labels)) == len(labels) == len(counts) == len(links) == len(colors)
            and all(type(n) is int and n >= 0 for n in counts) and sum(counts) > 0
            and all(link.startswith('?library=1&') for link in links), 'bad distribution')
    if domain == 'engineering':
        tabs = values(b'collection')[1][0]['tabs']
        require(sum(counts) == sum(t['total'] for t in tabs if t['id']=='repository')
                and values(b'ranking')[0], 'bad repository denominator')
    else:
        require(values(b'metric')[1][0] == sum(counts), 'inconsistent metric')


def sports_probe(port, state):
    slug = '%E5%81%A5%E5%BA%B7%E4%BD%93%E8%82%B2'
    page, content = '/' + slug, '/api/pages/' + slug + '/content/'
    if state['web']['image'] == PRE_SPORTS_WEB:
        get(port, page, 404)
        get(port, content, 404)
        return
    get(port, page)
    html = get(port, content)
    required = [b'lifelog-act-cell', b'lifelog-act-sig', b'data-type="heatmap"',
                b'data-type="detail"', b'data-type="line"', b'data-type="stack"']
    if has_archive(state):
        archive_probe(html, 'sport')
        if has_insights(state):
            summary_probe(html, 'sport')
        required = [b'data-type="heatmap"', b'data-type="line"', b'data-type="stack"']
    blocked = [b'widget-error', b'data-values="[]"', b'data-values=""', b'location_name',
               b'rawSql', b'Bearer ', b'activity.session', b'geo.track_points', b'raw.external_event']
    require(all(s in html for s in required) and not any(s in html for s in blocked), 'sports contract')
    for name in ['detail', 'line', 'stack']:
        get(port, '/assets/visuals/public/' + name + '.mjs')


PRE_ENGINEERING_WEB = 'localhost/glance-web@sha256:6c2535e4a4cf53711e38dcbb864d4f5694802c1ff424c065ee492f4847b3e976'


def engineering_probe(port, state):
    slug = '%E5%B7%A5%E7%A8%8B'
    page, content = '/' + slug, '/api/pages/' + slug + '/content/'
    if state['web']['image'] in (PRE_SPORTS_WEB, PRE_ENGINEERING_WEB):
        get(port, page, 404)
        get(port, content, 404)
        return
    get(port, page)
    html = get(port, content)
    if has_insights(state):
        require(b'data-activity-year=' not in html and b'engineering-calendar' not in html, 'extra calendar stats')
        summary_probe(html, 'engineering')
    else:
        get(port, '/assets/engineering.js')
        require(b'data-activity-year="' in html, 'legacy stats missing')
    blocked = [b'widget-error', b'rawSql', b'Bearer ', b'repository_id', b'is_private',
               b'raw.external_event', b'engineering.repository', b'account_id']
    match = re.search(rb'data-type="heatmap" data-values="([^"]+)"', html)
    require(match and not any(s in html for s in blocked), 'engineering contract')
    dates, weeks, weekdays, counts, weights, labels = json.loads(unescape(match[1].decode()))
    require(len(dates) > 0 and all(len(c) == len(dates) for c in (weeks, weekdays, counts, weights, labels))
            and all(re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', d) for d in dates)
            and all(type(n) is int and n >= 0 for c in (weeks, weekdays, counts) for n in c)
            and counts == weights and all(s == '' for s in labels), 'engineering daily aggregates')


def probe(port, state):
    for path in ["/", "/assets/grid/", "/assets/grid/src/hero.mjs", "/assets/visuals/runtime.mjs"]:
        require(len(get(port, path)) > 100, "empty public file")
    media = get(port, "/api/pages/%E6%96%87%E5%A8%B1/content/")
    if has_archive(state):
        archive_probe(media, 'media')
        if has_insights(state):
            summary_probe(media, 'media')
            for part in ('distribution', 'metric', 'ranking'):
                get(port, '/assets/visuals/public/' + part + '.mjs')
        archive_probe(get(port,'/api/pages/%E5%B7%A5%E7%A8%8B/content/'), 'engineering')
        get(port, '/assets/visuals/public/collection.mjs')
    require((has_archive(state) or media.count(b"lifelog-work-row") >= 1) and media.count(b"/assets/covers/") >= 20
            and b'heatmap' in media and b'widget-error' not in media and b'/lifelog-covers/' not in media
            and b'data-values="[]"' not in media and b'data-values=""' not in media
            and b'Bearer ' not in media and b'rawSql' not in media, "media contract")
    cover = re.search(rb"/assets/covers/[a-z]+/[0-9]+\.(?:png|jpg)", media)
    require(cover and get(port, cover[0].decode()).startswith((b"\xff\xd8", b"\x89PNG")), "cover unavailable")
    sports_probe(port, state)
    engineering_probe(port, state)
    for path in ['/assets/local.css', '/assets/visuals/private/detail.mjs']:
        get(port, path, 404)


@contextmanager
def smoke(state, tmp):
    spec = tmp / "candidate.yaml"
    spec.write_text(compose(state).replace("127.0.0.1:18085:", "127.0.0.1:18086:")
                    .replace("restart: unless-stopped", 'restart: "no"'))
    require(spec.read_text().count("127.0.0.1:18086:8080") == 1, "staging port")
    cli = ("docker", "compose", "-p", "glance-delivery-test", "-f", str(spec))
    try:
        run(*cli, "up", "--pull", "never", "--no-build", "-d", "--wait", "--wait-timeout", "155", timeout=175)
        probe(18086, state)
        standby = run(*cli, "ps", "-q", "web")
        require(re.fullmatch("[a-f0-9]{64}", standby), "invalid standby id")
        require(run("docker", "network", "inspect", "glance-edge_handoff", "-f",
                    "{{.Internal}}") == "true", "handoff network must be internal")
        run("docker", "network", "connect", "--alias", "ship-standby", "glance-edge_handoff", standby)
        run("docker", "exec", "glance-edge-https-1", "wget", "-q", "-T", "5", "-O", "/dev/null",
            "http://ship-standby:8080/api/healthz")
        if has_archive(state):
            query = run(*cli, 'ps', '-q', 'query')
            require(re.fullmatch('[0-9a-f]{64}', query), 'invalid query standby')
            run('docker', 'network', 'connect', '--alias', 'ship-index', 'glance-edge_handoff', query)
            for domain in ('media','sport','engineering'):
                run('docker','exec','glance-edge-https-1','wget','-q','-T','5','-O','/dev/null',
                    'http://ship-index:18083/archive/v1/' + domain + '/index')
        yield
        time.sleep(3)  # Outlast Caddy's passive failure window before retiring the standby.
    finally:
        run(*cli, "down", "--timeout", "15", timeout=45)


def running(state):
    uid = (ROOT / "uuid").read_text().strip()
    boxes = json.loads(run("docker", "inspect", "web-" + uid, "query-" + uid))
    require(len(boxes) == 2, "missing containers")
    for role, box in zip(REPOS, boxes):
        if box["Config"]["Image"] != state[role]["image"] or (box["State"].get("Health") or {}).get("Status") != "healthy":
            return False
        ports = box["HostConfig"]["PortBindings"] or {}
        require(ports == ({"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "18085"}]} if role == "web" else {}),
                "runtime exposure")
    return True


def wait_ready(state):
    for _ in range(95):
        time.sleep(2)
        try:
            if running(state):
                probe(18085, state)
                return
        except (ValueError, OSError):
            continue
    raise RuntimeError("readiness timeout")


def write_state(state):
    tmp = ROOT / "state.new"
    tmp.write_text(json.dumps(state, indent=2) + "\n")
    tmp.replace(ROOT / "state.json")


def deploy(history, target):
    previous = history["current"]
    platform(previous)
    require(running(previous), "prior pair is not healthy")
    write_state({**history, "pending": target})
    try:
        platform(previous, target)
        wait_ready(target)
        write_state({"current": target, "previous": previous})
    except Exception:
        report("activation failed; restoring last healthy pair")
        # Compare-and-swap: never overwrite a concurrent administrator edit.
        try:
            platform(target, previous)
        except Exception:
            platform(previous)
        wait_ready(previous)
        write_state(history)
        report("previous pair verified")
        raise


def main(role):
    os.umask(0o077)
    with (ROOT / "lock").open("a") as lock, tempfile.TemporaryDirectory(dir=ROOT) as tmpdir:
        tmp = Path(tmpdir)
        if role in REPOS:
            signal.alarm(480)
            archive = tmp / "image.tar.gz"
            run_id, attempt, sha, digest = receive(sys.stdin.buffer, archive)
            signal.alarm(0)
            report("validating " + role + " " + sha + " run " + run_id)
            trusted(role, run_id, attempt, sha, digest)
        fcntl.flock(lock, fcntl.LOCK_EX)
        history = json.loads((ROOT / "state.json").read_text())
        old = history["current"]
        if role == "check":
            platform(old)
            require(running(old), "running pair mismatch")
            probe(18085, old)
            return
        if role == "confirm-restored":
            require("pending" in history, "no interrupted delivery")
            platform(old)
            require(running(old), "base not restored")
            probe(18085, old)
            (ROOT / ("interrupted-" + str(time.time_ns()) + ".json")).write_bytes((ROOT / "state.json").read_bytes())
            del history["pending"]
            write_state(history)
            return
        require("pending" not in history, "interrupted delivery; operator review required")
        if role == "rollback":
            with smoke(history["previous"], tmp):
                deploy(history, history["previous"])
            return
        require(role in REPOS and shutil.disk_usage(ROOT).free > 4 * 1024**3, "delivery unavailable")
        ref = import_image(role, sha, archive)
        target = {**old, role: {"image": ref, "commit": sha, "run": run_id, "archive": digest}}
        report("candidate " + ref)
        platform(old)
        with smoke(target, tmp):
            current(role, sha)
            if ref != old[role]["image"]:
                report("candidate passed; switching Coolify")
                deploy(history, target)
            else:
                require(running(old), "runtime mismatch")
                probe(18085, old)
        report("OK " + sha + " " + ref)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as error:
        # No page bodies, env, subprocess stderr, URIs or database errors in CI logs.
        report("FAIL " + (str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__))
        sys.exit(1)
