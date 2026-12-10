<?php
declare(strict_types=1);

function world_json(string $path): array {
    if (!is_file($path)) return [];
    $value = json_decode((string)file_get_contents($path), true);
    if (!is_array($value)) zeknova_error('World data requires recovery.', 503);
    return $value;
}

function world_publish(string $path, array $value): void {
    $bytes = json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $tmp = $path . '.tmp-' . bin2hex(random_bytes(8));
    if (file_put_contents($tmp, $bytes) !== strlen($bytes) || !rename($tmp, $path)) {
        @unlink($tmp);
        zeknova_error('World write failed.', 503);
    }
    chmod($path, 0640);
}

// Callers keep the returned lock alive through their final write.
function world_open(string $team): array {
    $path = zeknova_save_path($team);
    $lock = fopen($path . '.lock', 'c+');
    if (!$lock || !flock($lock, LOCK_EX)) zeknova_error('World unavailable.', 503);
    world_finish_save($team);
    $shared = world_json($path);
    if (!isset($shared['generation'])) {
        $shared['generation'] = bin2hex(random_bytes(16));
        $shared['version'] = 2;
        world_publish($path, $shared);
    }
    return [$lock, $shared];
}

function world_expect(array $shared, array $input): void {
    $expected = $input['expectedGeneration'] ?? $_SERVER['HTTP_X_ZEKNOVA_GENERATION'] ?? null;
    if (!$expected) zeknova_error('Reload to obtain a world generation.', 428);
    if ($expected !== $shared['generation']) zeknova_error('World generation closed. Reload the current world.', 412);
}

function world_path(string $original, array $shared): string {
    return isset($shared['resetAt']) ? $original . '.' . $shared['generation'] : $original;
}

// An officer keeps earned XP across team resets. Older v4 saves put XP in
// the player transform. Never import that transform, rank or campaign inventory.
function world_officer_xp(array $snapshot): array {
    $fields = [];
    $extension = $snapshot['zge']['player'] ?? [];
    foreach (['xp','rankXp'] as $field) {
        $value = $extension[$field] ?? ($field === 'xp' ? ($snapshot['player']['xp'] ?? null) : null);
        if ((is_int($value) || is_float($value)) && $value >= 0) $fields[$field] = $value;
    }
    return $fields;
}

// A process loss between the private and shared renames is recovered before
// any subsequent team writer, including reset, can enter the world.
function world_finish_save(string $team): void {
    $path = zeknova_save_path($team);
    $journal = $path . '.pending';
    if (!is_file($journal)) return;
    $job = world_json($journal);
    $personal = $job['personal'];
    $shared = $job['shared'];
    $base = zeknova_personal_save_path($team, $personal['user']['id']);
    $privatePath = world_path($base, $shared);
    $xp = world_officer_xp($personal);
    if ($xp) world_publish($base . '.xp', $xp + world_json($base . '.xp'));
    world_publish($privatePath, $personal);
    world_publish($path, $shared);
    if (!unlink($journal)) zeknova_error('Save recovery incomplete.', 503);
}
