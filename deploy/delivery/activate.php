<?php
// Run only inside the pinned Coolify 4.7.13 container. No API token, no external input.
use App\Models\{Service,InstanceSettings};
use App\Actions\Service\StartService;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Yaml\Yaml;

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

function checkTarget($service, $raw) {
    if ($service->name !== 'glance-public' || $service->server_id != 0 ||
        $service->environment->project->name !== 'Personal Glance' ||
        $service->environment->name !== 'production' || $service->server->proxyType() !== 'NONE' ||
        InstanceSettings::findOrFail(0)->is_api_enabled) throw new RuntimeException('wrong target');
    $desired = Yaml::parse($raw)['services'];
    $actual = Yaml::parse($service->docker_compose)['services'];
    if (count($actual) !== 2 || count($desired) !== 2) throw new RuntimeException('unexpected services');
    foreach (['web', 'query'] as $name) {
        $item = $actual[$name];
        $want = $desired[$name];
        if ($item['image'] !== $want['image'] ||
            !preg_match('#^localhost/glance-'.$name.'@sha256:[a-f0-9]{64}$#D', $item['image']) ||
            ($item['ports'] ?? []) !== ($name === 'web' ? ['127.0.0.1:18085:8080'] : []) ||
            $item['volumes'] !== $want['volumes'] || $item['entrypoint'] !== $want['entrypoint'] ||
            !empty($item['privileged']) || !empty($item['network_mode']) || !empty($item['build'])) {
            throw new RuntimeException('unexpected compose');
        }
    }
}

try {
    $args = json_decode(stream_get_contents(STDIN), true, 8, JSON_THROW_ON_ERROR);
    $service = DB::transaction(function () use ($args) {
        $s = Service::where('uuid', $args['uuid'])->lockForUpdate()->firstOrFail();
        if (!hash_equals($args['expected'], hash('sha256', $s->docker_compose_raw))) {
            throw new RuntimeException('out of band change');
        }
        checkTarget($s, $s->docker_compose_raw);
        if (isset($args['next'])) {
            $s->docker_compose_raw = $args['next'];
            $s->save();
            $s->parse();
            $s->ensureDockerComposeAccepted();
            $s->refresh();
            checkTarget($s, $args['next']);
            if ($s->docker_compose_raw !== $args['next']) throw new RuntimeException('input changed');
        }
        return $s;
    });
    if (isset($args['next'])) StartService::dispatch($service, false);
    echo "OK\n";
} catch (Throwable $error) {
    fwrite(STDERR, "Coolify refused activation\n");
    exit(1);
}
