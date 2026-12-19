<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/world-records.php';
require_once __DIR__ . '/index-store.php';

/**
 * Server-authoritative flagship construction command endpoint.
 *
 * Enforces authentication, team isolation, campaign generation, optimistic
 * concurrency (baseRevision), command idempotency (bounded 256-entry ledger),
 * officer rank gates, world bounds, atomic file commit, SQLite leaderboard
 * indexing, and room mirroring so connected SSE subscribers update immediately.
 */

$user = zeknova_require_user();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    zeknova_error('Method not allowed.', 405);
}

$input = zeknova_json_input();
$team = zeknova_team_key((string)($user['teamCode'] ?? ''));
if (zeknova_team_key((string)($input['teamCode'] ?? $team)) !== $team) {
    zeknova_error('Cannot issue commands for another team world.', 403);
}

$commandId = trim((string)($input['commandId'] ?? ''));
if ($commandId === '' || !preg_match('/^[a-zA-Z0-9_.:-]{1,100}$/', $commandId)) {
    zeknova_error('Valid commandId is required.', 422);
}

$action = (string)($input['action'] ?? '');
if (!in_array($action, ['build', 'repair', 'demolish'], true)) {
    zeknova_error('Unsupported command action.', 422);
}

$sharedPath = zeknova_save_path($team);
$lock = fopen($sharedPath . '.lock', 'c+');
if ($lock === false || !flock($lock, LOCK_EX)) {
    if (is_resource($lock)) fclose($lock);
    zeknova_error('Unable to lock team world data.', 503);
}

$closeLock = static function () use (&$lock): void {
    if (is_resource($lock)) {
        flock($lock, LOCK_UN);
        fclose($lock);
        $lock = null;
    }
};

$shared = campaign_read($sharedPath);
$campaignId = campaign_check($shared, $input, $user);

$ledger = is_array($shared['commandLedger'] ?? null) ? $shared['commandLedger'] : [];
if (isset($ledger[$commandId]) && is_array($ledger[$commandId])) {
    $receipt = $ledger[$commandId];
    $receipt['duplicate'] = true;
    $closeLock();
    zeknova_response($receipt);
}

$currentRevision = (int)($shared['revision'] ?? 0);
if (array_key_exists('baseRevision', $input) && $input['baseRevision'] !== null) {
    if (!is_int($input['baseRevision']) || $input['baseRevision'] !== $currentRevision) {
        $closeLock();
        zeknova_response(['error' => 'revision-conflict', 'revision' => $currentRevision], 409);
    }
}

$buildings = is_array($shared['buildings'] ?? null) ? array_values($shared['buildings']) : [];
$serverState = zeknova_verify_campaign_state($buildings);
$officerRank = $serverState['rank'];
$nowMs = (int)floor(microtime(true) * 1000);
$affected = null;

if ($action === 'build') {
    $rawBuilding = $input['building'] ?? null;
    if (!is_array($rawBuilding)) {
        $closeLock();
        zeknova_error('Building payload is required.', 422);
    }
    $record = zeknova_world_record($rawBuilding, $nowMs);
    if ($record === null) {
        $closeLock();
        zeknova_error('Invalid building record.', 422);
    }
    if (!zeknova_rank_allows_building($officerRank, (string)$record['type'])) {
        $closeLock();
        zeknova_response([
            'error' => 'rank-required',
            'rank' => $officerRank,
            'requiredRank' => zeknova_building_min_rank((string)$record['type']),
        ], 403);
    }
    if (count($buildings) >= 3000) {
        $closeLock();
        zeknova_error('Team world exceeds the prototype building limit.', 413);
    }
    foreach ($buildings as $existing) {
        if (is_array($existing) && (string)($existing['id'] ?? '') === (string)$record['id']) {
            $closeLock();
            zeknova_response(['error' => 'building-exists', 'id' => (string)$record['id']], 409);
        }
    }
    $record['health'] = 1000;
    $record['maxHealth'] = 1000;
    $record['healthUpdatedAt'] = $nowMs;
    $record['placedBy'] = (string)($user['id'] ?? '');
    $buildings[] = $record;
    $affected = $record;
} elseif ($action === 'repair') {
    $targetId = trim((string)($input['buildingId'] ?? ''));
    if ($targetId === '') {
        $closeLock();
        zeknova_error('buildingId is required.', 422);
    }
    $found = false;
    foreach ($buildings as $idx => $existing) {
        if (is_array($existing) && (string)($existing['id'] ?? '') === $targetId) {
            $buildings[$idx]['health'] = 1000;
            $buildings[$idx]['maxHealth'] = 1000;
            $buildings[$idx]['healthUpdatedAt'] = $nowMs;
            $affected = $buildings[$idx];
            $found = true;
            break;
        }
    }
    if (!$found) {
        $closeLock();
        zeknova_error('Building not found.', 404);
    }
} elseif ($action === 'demolish') {
    $targetId = trim((string)($input['buildingId'] ?? ''));
    if ($targetId === '') {
        $closeLock();
        zeknova_error('buildingId is required.', 422);
    }
    $remaining = [];
    foreach ($buildings as $existing) {
        if (is_array($existing) && (string)($existing['id'] ?? '') === $targetId) {
            $affected = $existing;
            continue;
        }
        $remaining[] = $existing;
    }
    if ($affected === null) {
        $closeLock();
        zeknova_error('Building not found.', 404);
    }
    $buildings = $remaining;
}

$nextRevision = $currentRevision + 1;
$verified = zeknova_verify_campaign_state($buildings);
$receipt = [
    'ok' => true,
    'duplicate' => false,
    'commandId' => $commandId,
    'action' => $action,
    'revision' => $nextRevision,
    'verified' => $verified,
    'building' => $affected,
];

$ledger[$commandId] = $receipt;
if (count($ledger) > 256) {
    $ledger = array_slice($ledger, -256, null, true);
}

$nextShared = [
    'campaignId' => $campaignId,
    'version' => 1,
    'revision' => $nextRevision,
    'buildings' => $buildings,
    'worldProgress' => is_array($shared['worldProgress'] ?? null) ? $shared['worldProgress'] : [
        'harvestedTreeIds' => [],
        'treeHarvestedAt' => (object)[],
        'collectedPowerUpIds' => [],
        'minedRockIds' => [],
    ],
    'summary' => zeknova_team_summary(
        $user,
        ['civilizationScore' => $verified['score'], 'phase' => $verified['phase']],
        is_array($shared['summary'] ?? null) ? $shared['summary'] : [],
        $verified
    ),
    'commandLedger' => $ledger,
    'updatedAt' => gmdate('c'),
];

$encoded = json_encode($nextShared, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
$tmp = $sharedPath . '.tmp-' . bin2hex(random_bytes(4));
if ($encoded === false || file_put_contents($tmp, $encoded, LOCK_EX) === false || !rename($tmp, $sharedPath)) {
    @unlink($tmp);
    $closeLock();
    zeknova_error('Unable to persist authoritative command.', 500);
}
@chmod($sharedPath, 0640);
zeknova_index_upsert_leaderboard(basename($sharedPath), zeknova_leaderboard_row($nextShared));

// Mirror authoritative buildings into the team room file so SSE stream subscribers receive updates immediately.
$roomPath = zeknova_room_path($team);
$roomHandle = @fopen($roomPath, 'c+');
if (is_resource($roomHandle) && @flock($roomHandle, LOCK_EX)) {
    $rawRoom = stream_get_contents($roomHandle);
    $room = is_string($rawRoom) && trim($rawRoom) !== '' ? json_decode($rawRoom, true) : null;
    if (!is_array($room)) {
        $room = [
            'version' => 1,
            'revision' => 0,
            'players' => [],
            'world' => [
                'gameId' => $campaignId,
                'buildings' => [],
                'harvestedTreeIds' => [],
                'treeHarvestedAt' => (object)[],
                'collectedPowerUpIds' => [],
                'minedRockIds' => [],
                'rockMinedAt' => (object)[],
            ],
        ];
    }
    $room['revision'] = (int)($room['revision'] ?? 0) + 1;
    $room['saveRevision'] = $nextRevision;
    $room['world']['gameId'] = $campaignId;
    $room['world']['buildings'] = $buildings;
    $roomJson = json_encode($room, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($roomJson !== false) {
        rewind($roomHandle);
        ftruncate($roomHandle, 0);
        fwrite($roomHandle, $roomJson);
        fflush($roomHandle);
    }
    flock($roomHandle, LOCK_UN);
    fclose($roomHandle);
} elseif (is_resource($roomHandle)) {
    fclose($roomHandle);
}

$closeLock();
zeknova_response($receipt);
