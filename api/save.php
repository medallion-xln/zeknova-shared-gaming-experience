<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/world-records.php';

$user = zeknova_require_user();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$team = zeknova_team_key((string)$user['teamCode']);
require_once __DIR__ . '/world-generation.php';
[$lock, $shared] = world_open($team);
$personalPath = world_path(zeknova_personal_save_path($team, (string)$user['id']), $shared);
$sharedPath = zeknova_save_path($team);

function compose_save(array $personal, array $shared): array {
    if (!$personal) return [];
    $personal['buildings'] = $shared['buildings'] ?? $personal['buildings'] ?? [];
    $personal['worldProgress'] = array_merge($personal['worldProgress'] ?? [], $shared['worldProgress'] ?? []);
    $personal['persistence']['sharedRevision'] = (int)($shared['revision'] ?? 0);
    // PHP's associative JSON decoder loses the object shape of empty maps.
    // JavaScript drops named properties added to arrays on the next save.
    if (isset($personal['missionStats'])) {
        $stats = (array)$personal['missionStats'];
        foreach (['bossDefeats','biomeStats','rockMinedAt','aoResourceCollected','commissioningEncounters','worldJuggernauts'] as $map) {
            if (isset($stats[$map])) $stats[$map] = (object)$stats[$map];
        }
        $personal['missionStats'] = (object)$stats;
    }
    return $personal;
}

if ($method === 'GET') {
    if (isset($_SERVER['HTTP_X_ZEKNOVA_GENERATION'])) world_expect($shared, []);
    $requested = zeknova_team_key((string)($_GET['team'] ?? $team));
    if ($requested !== $team) zeknova_error('You do not have access to this team world.', 403);
    $personal = world_personal_snapshot($personalPath, $shared);
    $resetAt = $shared['resetAt'] ?? $shared['legacyReset']['at'] ?? null;
    if (!$personal && $resetAt !== null) {
        $personal = ['version'=>4,'gameId'=>$shared['generation'],'runId'=>$shared['generation'],
            'user'=>$user,'missionStats'=>(object)[],'phase'=>1,'civilizationScore'=>0,
            'worldProgress'=>[],'resetAt'=>$resetAt,'createdAt'=>$resetAt,
            'updatedAt'=>$shared['updatedAt']];
        $base = zeknova_personal_save_path($team, (string)$user['id']);
        $xp = world_json($base . '.xp') + world_officer_xp(world_json($base));
        if ($xp) $personal['zge'] = ['schema'=>'zge.save-extension.v1','player'=>$xp];
    }
    zeknova_response(['generation'=>$shared['generation'], 'save' => $personal ? compose_save($personal, $shared) : null]);
}
if ($method !== 'POST') zeknova_error('Method not allowed.', 405);

$input = zeknova_json_input();
world_expect($shared, $input);
if (zeknova_team_key((string)($input['user']['teamCode'] ?? '')) !== $team) zeknova_error('Cannot write another team’s world.', 403);
if (!in_array($input['version'] ?? null, [1,2,3,4], true) || !is_array($input['buildings'] ?? null)) zeknova_error('Invalid save snapshot.', 422);
if (count($input['buildings']) > 3000) zeknova_error('Save exceeds the prototype building limit.', 413);
$nowMs = (int)floor(microtime(true) * 1000);
foreach ($input['buildings'] as &$record) {
    $normalized = is_array($record) ? zeknova_world_record($record, $nowMs) : null;
    if ($normalized === null) zeknova_error('Invalid building record.', 422);
    $record = $normalized;
}
unset($record);

$personal = world_personal_snapshot($personalPath, $shared);
$operationId = substr(trim((string)($input['persistence']['operationId'] ?? '')), 0, 128);
$currentRevision = (int)($personal['persistence']['revision'] ?? 0);
if ($operationId !== '' && $operationId === ($personal['persistence']['operationId'] ?? '')) {
    flock($lock, LOCK_UN); fclose($lock);
    zeknova_response(['ok'=>true, 'duplicate'=>true, 'revision'=>$currentRevision]);
}
$baseRevision = isset($input['persistence']['baseRevision']) ? (int)$input['persistence']['baseRevision'] : null;
if ($baseRevision !== null && $baseRevision < $currentRevision) {
    flock($lock, LOCK_UN); fclose($lock);
    zeknova_error('Save snapshot is stale at revision ' . $currentRevision . '.', 409);
}

$byId = [];
foreach (array_merge($shared['buildings'] ?? [], $input['buildings']) as $building) {
    if (!is_array($building) || !isset($building['id'])) continue;
    $id = (string)$building['id']; $old = $byId[$id] ?? null;
    if (!is_array($old) || (int)($building['healthUpdatedAt'] ?? 0) >= (int)($old['healthUpdatedAt'] ?? 0)) $byId[$id] = $building;
}
if (count($byId) > 3000) {
    flock($lock, LOCK_UN); fclose($lock);
    zeknova_error('Team world exceeds the prototype building limit.', 413);
}
$progress = [];
foreach (['collectedPowerUpIds','minedRockIds'] as $key) {
    $progress[$key] = array_values(array_unique(array_merge($shared['worldProgress'][$key] ?? [], $input['worldProgress'][$key] ?? [])));
}
$nowMs = (int)floor(microtime(true)*1000); $treeTimes = [];
foreach ([$shared,$input] as $snapshot) {
    $times = $snapshot['worldProgress']['treeHarvestedAt'] ?? [];
    foreach (($snapshot['worldProgress']['harvestedTreeIds'] ?? []) as $id) {
        $id = preg_replace('/[^a-zA-Z0-9_.:-]/', '', (string)$id) ?? '';
        if ($id !== '') $treeTimes[$id] = max((int)($treeTimes[$id] ?? 0), (int)($times[$id] ?? $nowMs));
    }
}
foreach ($treeTimes as $id=>$at) if ($at <= 0 || $nowMs-$at >= 10800000) unset($treeTimes[$id]);
$progress['treeHarvestedAt']=$treeTimes; $progress['harvestedTreeIds']=array_keys($treeTimes);
$nextShared = ['version'=>2,'revision'=>(int)($shared['revision']??0)+1,'buildings'=>array_values($byId),'worldProgress'=>$progress,'summary'=>zeknova_team_summary($user, $input, $shared['summary'] ?? []),'updatedAt'=>gmdate('c')] + $shared;
$input['user']=$user; $input['updatedAt']=gmdate('c');
$input['persistence']=['revision'=>$currentRevision+1,'baseRevision'=>$currentRevision+1,'operationId'=>$operationId ?: hash('sha256',(string)$user['id'].':'.json_encode($input))];
world_publish($sharedPath . '.pending', ['shared'=>$nextShared,'personal'=>$input]);
world_finish_save($team);
flock($lock,LOCK_UN); fclose($lock);
zeknova_response(['ok'=>true,'duplicate'=>false,'updatedAt'=>$input['updatedAt'],'revision'=>$currentRevision+1]);
