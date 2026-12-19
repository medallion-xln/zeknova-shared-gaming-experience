<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/index-store.php';
require_once __DIR__ . '/world-records.php';
require_once __DIR__ . '/forest/Observations.php';

$user = zeknova_require_user();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$team = zeknova_team_key((string)$user['teamCode']);
$personalPath = zeknova_personal_save_path($team, (string)$user['id']);
$sharedPath = zeknova_save_path($team);

function current_personal(string $path, string $id): array {
    $personal = campaign_read($path);
    if (($personal['campaignId'] ?? 'initial') === $id) return $personal;
    return ['version'=>4, 'campaignId'=>$id, 'gameId'=>$id, 'buildings'=>[], 'missionStats'=>[],
        'worldProgress'=>[], 'civilizationScore'=>0, 'phase'=>1];
}
function write_save(string $path, array $value): void {
    $json = json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) zeknova_error('Unable to encode save data.', 500);
    $tmp = $path . '.tmp-' . bin2hex(random_bytes(4));
    if (file_put_contents($tmp, $json, LOCK_EX) === false || !rename($tmp, $path)) {
        @unlink($tmp); zeknova_error('Unable to persist save data.', 500);
    }
    @chmod($path, 0640);
}
function compose_save(array $personal, array $shared): array {
    if (!$personal) return [];
    $personal['buildings'] = $shared['buildings'] ?? $personal['buildings'] ?? [];
    $personal['worldProgress'] = array_merge($personal['worldProgress'] ?? [], $shared['worldProgress'] ?? []);
    $personal['persistence']['sharedRevision'] = (int)($shared['revision'] ?? 0);
    return $personal;
}

if ($method === 'GET') {
    $requested = zeknova_team_key((string)($_GET['team'] ?? $team));
    if ($requested !== $team) zeknova_error('You do not have access to this team world.', 403);
    $lock = campaign_lock($sharedPath, LOCK_SH);
    $shared = campaign_read($sharedPath);
    $id = $shared['campaignId'] ?? 'initial';
    $personal = current_personal($personalPath, $id);
    $rank = zeknova_rank_for_infrastructure(zeknova_standing_projects($team));
    zeknova_response(['campaignId'=>$id, 'rank'=>$rank, 'officerId'=>(string)$user['id'],
        'save'=>$personal ? compose_save($personal, $shared) : null]);
}
if ($method !== 'POST') zeknova_error('Method not allowed.', 405);

$input = zeknova_json_input();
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

$lock = fopen($sharedPath . '.lock', 'c+');
if ($lock === false || !flock($lock, LOCK_EX)) zeknova_error('Unable to lock team world data.', 503);
$shared = campaign_read($sharedPath);
$campaignId = campaign_check($shared, $input, $user);
if (isset($input['user']['id']) && (string)$input['user']['id'] !== (string)$user['id']) {
    zeknova_error('Cannot write another officer’s save.', 403);
}
$personal = current_personal($personalPath, $campaignId);
$operationId = substr(trim((string)($input['persistence']['operationId'] ?? '')), 0, 128);
$currentRevision = (int)($personal['persistence']['revision'] ?? 0);
if ($operationId !== '' && $operationId === ($personal['persistence']['operationId'] ?? '')) {
    flock($lock, LOCK_UN); fclose($lock);
    zeknova_response(['ok'=>true, 'duplicate'=>true, 'revision'=>$currentRevision]);
}
$baseRevision = isset($input['persistence']['baseRevision']) ? (int)$input['persistence']['baseRevision'] : null;
// The previous request may have committed just as connectivity dropped.
// Only the immediate successor of that exact operation can advance from
// the older base. A different tab's snapshot remains a conflict.
$predecessor = $input['persistence']['predecessor'] ?? null;
$followsReceipt = is_string($predecessor) && $predecessor !== ''
    && $predecessor === ($personal['persistence']['operationId'] ?? null)
    && $baseRevision === $currentRevision - 1;
if ($baseRevision !== null && $baseRevision !== $currentRevision && !$followsReceipt) {
    flock($lock, LOCK_UN); fclose($lock);
    zeknova_response(['error'=>'save-changed','revision'=>$currentRevision], 409);
}

// Regional progress is personal and monotonic within this campaign. Protect it
// from older clients that still post only the global resourcesCollected total.
$priorStats = $personal['missionStats'] ?? [];
$stats = $input['missionStats'] ?? [];
if (!is_array($stats)) zeknova_error('Invalid mission statistics.', 422);
if (isset($stats['aoResourceCollected']) || isset($priorStats['aoResourceCollected'])) {
    $counts = [];
    $completed = [];
    foreach (ZEKNOVA_BIOME_BANDS as $region) {
        foreach ([$priorStats, $stats] as $source) {
            $count = $source['aoResourceCollected'][$region] ?? 0;
            if (is_int($count) && $count > 0 && $count <= 9007199254740991) {
                $counts[$region] = max($counts[$region] ?? 0, $count);
            }
            if (is_array($source['completedAOs'] ?? null) && in_array($region, $source['completedAOs'], true)) {
                $completed[$region] = true;
            }
        }
    }
    $input['missionStats']['aoResourceCollected'] = $counts;
    $input['missionStats']['completedAOs'] = array_keys($completed);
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
$buildingsList = array_values($byId);
$bossDefeats = is_array($input['missionStats']['bossDefeats'] ?? null) ? $input['missionStats']['bossDefeats'] : [];
$verifiedState = zeknova_verify_campaign_state($buildingsList, $bossDefeats);
$nextShared = ['campaignId'=>$campaignId,'version'=>1,'revision'=>(int)($shared['revision']??0)+1,'buildings'=>$buildingsList,'worldProgress'=>$progress,'summary'=>zeknova_team_summary($user, $input, $shared['summary'] ?? [], $verifiedState),'updatedAt'=>gmdate('c')];
$input['campaignId']=$campaignId; $input['user']=$user; $input['updatedAt']=gmdate('c');
$input['persistence']=['revision'=>$currentRevision+1,'baseRevision'=>$currentRevision+1,'operationId'=>$operationId ?: hash('sha256',(string)$user['id'].':'.json_encode($input))];
$nextShared['projectsSeen'] = Observations::construction(hash('sha256',$team),$campaignId,(string)$user['id'],$shared,$byId);
write_save($sharedPath,$nextShared); write_save($personalPath,$input);
zeknova_index_upsert_leaderboard(basename($sharedPath), zeknova_leaderboard_row($nextShared));
flock($lock,LOCK_UN); fclose($lock);
zeknova_response(['ok'=>true,'duplicate'=>false,'updatedAt'=>$input['updatedAt'],'revision'=>$currentRevision+1]);
