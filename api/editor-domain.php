<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/world-records.php';

$projectPath = getenv('ZEKNOVA_PROJECT_PATH') ?: dirname(__DIR__) . '/games/zeknova/project.json';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$host = parse_url('http://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST);
$local = ZEKNOVA_ENVIRONMENT === 'local'
    && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
    && in_array($host, ['127.0.0.1', 'localhost', '[::1]'], true);

function editor_read(string $path): array {
    $raw = @file_get_contents($path);
    $project = $raw !== false ? json_decode($raw, true) : null;
    if (!is_array($project)) zeknova_error('The ZekNova project file could not be read.', 503);
    if (empty($project['prefabs'])) $project['prefabs'] = (object)[];
    return $project;
}
function editor_validate(array $project): void {
    $bad = static fn(string $reason) => zeknova_error('Invalid ZekNova project: ' . $reason, 422);
    if (($project['schema'] ?? '') !== 'zge.sdk.project.v2' || ($project['id'] ?? '') !== 'zeknova' || ($project['entryWorld'] ?? '') !== 'main'
        || ($project['metadata']['game']['schema'] ?? '') !== 'zeknova.authoring.v1') $bad('project schema');
    if (isset($project['metadata']['game']['terrain3d'])) editor_validate_heightmap($project['metadata']['game']['terrain3d']);
    if (!empty($project['assets']) || !empty($project['plugins']) || !empty($project['rules'])) $bad('external assets and executable plugins are not supported by this bridge');
    $entities = $project['worlds']['main']['entities'] ?? null;
    if (!is_array($entities) || count($entities) > 2500) $bad('entity limit');
    $ids = []; $spawns = 0; $voxels = 0; $settings = 0; $missions = []; $objectives = []; $missionOrders = [];
    foreach ($entities as $entity) {
        $id = $entity['id'] ?? null; $c = $entity['components'] ?? []; $z = $c['zeknova'] ?? null; $t = $c['transform'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-zA-Z0-9_.:-]{1,100}$/', $id) || isset($ids[$id]) || !is_string($entity['name'] ?? null) || strlen($entity['name']) > 800) $bad('entity identity');
        $ids[$id] = true;
        if (!is_array($z) || !is_array($t) || !in_array($z['kind'] ?? '', ['settings','spawn','building','resource','tree','rock','prop','mission','objective'], true)
            || !is_string($z['type'] ?? null) || strlen($z['type']) > 80 || !is_string($z['sourceId'] ?? null) || strlen($z['sourceId']) > 160
            || !is_bool($z['enabled'] ?? null) || !is_bool($z['grounded'] ?? null) || !(is_int($z['amount'] ?? null) || is_float($z['amount'] ?? null)) || $z['amount'] < 0 || $z['amount'] > 999
            || !is_string($z['color'] ?? null) || !preg_match('/^#[a-fA-F0-9]{6}$/', $z['color'])) $bad('world object');
        foreach (['position','rotation','scale'] as $key) {
            if (!is_array($t[$key] ?? null) || count($t[$key]) !== 3) $bad('transform');
            foreach ($t[$key] as $v) if (!is_int($v) && !is_float($v) || !is_finite((float)$v)) $bad('finite transform');
        }
        if (abs($t['position'][0]) > 120 || abs($t['position'][2]) > 120 || abs($t['position'][1]) > 100
            || min($t['scale']) < .05 || max($t['scale']) > 20 || max(array_map('abs', $t['rotation'])) > M_PI * 20) $bad('world bounds');
        if ($z['kind'] === 'prop' && $z['type'] === 'voxel:solid' && ++$voxels > 512) $bad('voxel limit');
        if ($z['kind'] === 'building' && !in_array($z['type'], zeknova_building_types(), true)) $bad('building type');
        $resources = ['energy','water','minerals','iron','biomass','timber','data','credits','trust'];
        if ($z['kind'] === 'resource' && !in_array($z['type'], $resources, true)) $bad('resource type');
        if (in_array($z['kind'], ['tree','rock'], true) && $z['sourceId'] === '') $bad('generated object reference');
        if ($z['kind'] === 'spawn') { $spawns++; if (!$z['enabled']) $bad('spawn must remain enabled'); }
        if ($z['kind'] === 'settings') {
            $settings++; $s = $c['zeknovaSettings'] ?? [];
            foreach (['applyStartingResources','ambientThreats','training'] as $key) if (!is_bool($s[$key] ?? null)) $bad('game settings');
            if (!in_array($s['startingRank'] ?? '', ['ensign','lieutenant','captain'], true)) $bad('officer rank');
            foreach ($resources as $key) if (!(is_int($s[$key] ?? null) || is_float($s[$key] ?? null)) || $s[$key] < 0 || $s[$key] > 999) $bad('starting supplies');
        }
        if ($z['kind'] === 'mission') {
            $m = $c['zeknovaMission'] ?? [];
            if (!is_string($m['description'] ?? null) || strlen($m['description']) > 2000 || !is_int($m['order'] ?? null) || $m['order'] < 1 || $m['order'] > 100 || isset($missionOrders[$m['order']])) $bad('mission sequence');
            $missionOrders[$m['order']] = true; $missions[$id] = [];
        }
        if ($z['kind'] === 'objective') {
            $o = $c['zeknovaObjective'] ?? [];
            if (!is_string($o['missionId'] ?? null) || !in_array($o['type'] ?? '', ['reach','collect','build'], true)
                || !is_int($o['order'] ?? null) || $o['order'] < 1 || $o['order'] > 100
                || !is_string($o['description'] ?? null) || strlen($o['description']) > 2000
                || !(is_int($o['radius'] ?? null) || is_float($o['radius'] ?? null)) || $o['radius'] < .5 || $o['radius'] > 80
                || !is_int($o['target'] ?? null) || $o['target'] < 1 || $o['target'] > 999
                || !in_array($o['resource'] ?? '', $resources, true) || !in_array($o['buildingType'] ?? '', zeknova_building_types(), true)
                || !in_array($o['rewardResource'] ?? '', $resources, true) || !is_int($o['rewardAmount'] ?? null) || $o['rewardAmount'] < 0 || $o['rewardAmount'] > 999) $bad('mission objective');
            $objectives[] = $o;
        }
    }
    foreach ($objectives as $o) {
        if (!array_key_exists($o['missionId'], $missions)) $bad('objective references a missing mission');
        if (isset($missions[$o['missionId']][$o['order']])) $bad('duplicate objective sequence');
        $missions[$o['missionId']][$o['order']] = true;
    }
    if ($spawns !== 1 || $settings !== 1) $bad('one spawn and one settings entity required');
}
function editor_validate_heightmap($map): void {
    $bad = static fn() => zeknova_error('Invalid Terrain3D R16 heightmap.', 422);
    if (!is_array($map) || ($map['schema'] ?? null) !== 'zeknova.terrain3d-r16.v1') $bad();
    foreach (['width', 'height'] as $key) {
        if (!is_int($map[$key] ?? null) || $map[$key] < 2 || $map[$key] > 513) $bad();
    }
    $origin = $map['origin'] ?? null;
    if (!is_array($origin) || !array_is_list($origin) || count($origin) !== 2) $bad();
    $finite = static fn($value) => (is_int($value) || is_float($value)) && is_finite((float)$value);
    foreach ($origin as $value) if (!$finite($value) || abs($value) > 320) $bad();
    foreach (['spacing', 'minHeight', 'maxHeight'] as $key) if (!$finite($map[$key] ?? null)) $bad();
    if ($map['spacing'] < .25 || $map['spacing'] > 8 || $map['minHeight'] < -80
        || $map['maxHeight'] > 80 || $map['maxHeight'] <= $map['minHeight']) $bad();
    $size = $map['width'] * $map['height'] * 2;
    $data = $map['data'] ?? null;
    if (!is_string($data) || strlen($data) !== intdiv($size + 2, 3) * 4) $bad();
    $decoded = base64_decode($data, true);
    if ($decoded === false || strlen($decoded) !== $size || base64_encode($decoded) !== $data) $bad();
}
function editor_token(bool $local): ?string {
    if (!$local) return null;
    return $_SESSION['zeknova_editor_token'] ??= bin2hex(random_bytes(24));
}
function editor_input(bool $local): array {
    if (!$local) zeknova_error('Authoring requires the local development server.', 403);
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    $expectedOrigin = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '');
    if ($origin !== null && $origin !== $expectedOrigin) zeknova_error('Editor requests must originate from this development server.', 403);
    $input = zeknova_json_input();
    if (!is_string($input['token'] ?? null) || !hash_equals((string)($_SESSION['zeknova_editor_token'] ?? ''), $input['token']) || empty($_SESSION['zeknova_editor_token'])) zeknova_error('Reload the editor before saving this project.', 403);
    return $input;
}
