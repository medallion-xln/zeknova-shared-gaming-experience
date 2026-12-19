<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/index-store.php';

/** Archive the completed team score, then advance the shared campaign.
 * Personal snapshots from the previous run are ignored by save.php. */
$user = zeknova_require_user();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    zeknova_error('Method not allowed.', 405);
}

$teamCode = zeknova_team_key((string)($user['teamCode'] ?? ''));
$savePath = zeknova_personal_save_path($teamCode, (string)($user['id'] ?? ''));
$sharedSavePath = zeknova_save_path($teamCode);
$roomPath = zeknova_room_path($teamCode);

$newGameId = bin2hex(random_bytes(8));
$nowIso    = gmdate('c');

// Serialize the archive and reset with normal writes to the shared projection.
$sharedLock = fopen($sharedSavePath . '.lock', 'c+');
if ($sharedLock === false || !flock($sharedLock, LOCK_EX)) {
    if (is_resource($sharedLock)) fclose($sharedLock);
    zeknova_error('Unable to lock shared team world data.', 503);
}
$shared = campaign_read($sharedSavePath);
$previous = campaign_check($shared, zeknova_json_input(), $user);
$archive = campaign_read($savePath);
if (($archive['campaignId'] ?? 'initial') !== $previous) $archive = [];
if (is_array($shared['summary'] ?? null)) $archive['summary'] = $shared['summary'];
if ($archive) {
    $archivePath = ZEKNOVA_DATA_DIR . '/team-' . hash('sha256', $teamCode) . '-run-' . $newGameId . '.json';
    $archive['archivedAt'] = $nowIso;
    $archive['archivedGameId'] = $previous;
    $archived = json_encode($archive, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $archiveTmp = $archivePath . '.tmp-' . bin2hex(random_bytes(4));
    if ($archived === false || file_put_contents($archiveTmp, $archived, LOCK_EX) === false || !rename($archiveTmp, $archivePath)) {
        @unlink($archiveTmp);
        zeknova_error('Unable to archive the previous team run.', 500);
    }
    @chmod($archivePath, 0640);
    zeknova_index_upsert_leaderboard(basename($archivePath), zeknova_leaderboard_row($archive));
}

// Commit the generation first. Old personal snapshots become invisible
// without rewriting any officer files, even if the process stops here.
// Reset the authoritative shared save projection as well; other officers keep
// their private campaign files, but a deliberate team-world reset removes the
// installations and interactions that are shared by design.
$verifiedFresh = zeknova_verify_campaign_state([], []);
$nextShared = ['campaignId'=>$newGameId,'version'=>1,'revision'=>(int)($shared['revision']??0)+1,'buildings'=>[],'worldProgress'=>[
    'harvestedTreeIds'=>[],'treeHarvestedAt'=>(object)[],
    'collectedPowerUpIds'=>[],'minedRockIds'=>[]
],'summary'=>zeknova_team_summary($user, ['civilizationScore'=>0, 'phase'=>1], [], $verifiedFresh),'updatedAt'=>$nowIso];
$sharedFresh = json_encode($nextShared, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
$sharedTmp = $sharedSavePath . '.tmp-' . bin2hex(random_bytes(4));
if ($sharedFresh === false || file_put_contents($sharedTmp, $sharedFresh, LOCK_EX) === false || !rename($sharedTmp, $sharedSavePath)) {
    @unlink($sharedTmp);
    zeknova_error('Unable to persist the shared team reset.', 500);
}
zeknova_index_upsert_leaderboard(basename($sharedSavePath), zeknova_leaderboard_row($nextShared));


// ── Clear the shared room world so old buildings cannot re-sync ──────────
$roomHandle = fopen($roomPath, 'c+');
if ($roomHandle !== false && flock($roomHandle, LOCK_EX)) {
    $raw  = stream_get_contents($roomHandle);
    $room = $raw !== false && trim($raw) !== '' ? json_decode($raw, true) : null;
    if (!is_array($room)) {
        $room = ['version' => 1, 'revision' => 0, 'players' => [], 'world' => []];
    }
    unset($room['saveRevision'], $room['fieldSignals']);
    $room['players'] = [];
    $room['world'] = [
        'buildings'                => [],
        'harvestedTreeIds'         => [],
        'treeHarvestedAt'          => (object)[],
        'collectedPowerUpIds'      => [],
        'minedRockIds'             => [],
        'rockMinedAt'              => (object)[],
        'zeknovanAidCooldownUntil' => 0,
        'bossEncounter'            => null,
        'bossDamageEventIds'       => [],
        'bossDefeats'              => [],
        'gameId'                   => $newGameId,
        'resetAt'                  => $nowIso,
    ];
    $room['revision'] = (int)($room['revision'] ?? 0) + 1;
    $roomEncoded = json_encode($room, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($roomEncoded !== false) {
        ftruncate($roomHandle, 0);
        rewind($roomHandle);
        fwrite($roomHandle, $roomEncoded);
        fflush($roomHandle);
    }
    flock($roomHandle, LOCK_UN);
}
if (is_resource($roomHandle)) fclose($roomHandle);

/* ── Officer progression ──────────────────────────────────────────────────
   Rank lives in profile-{hash}.json, which this endpoint never touched. A
   "Restart Game" therefore wiped the world and then handed the player back
   their Captain rank on the next progression sync, because the profile still
   said captain and the client only ever promoted.

   Rank is derived from standing infrastructure, and a reset leaves none, so
   the honest value here is ensign with zero projects. Personal objectives are
   deliberately preserved: they are the player's own record across runs, not a
   property of the world that was just cleared. */
$profilePath = zeknova_profile_path($teamCode, (string)($user['id'] ?? ''));
$profileLock = fopen($profilePath, 'c+');
if ($profileLock !== false && flock($profileLock, LOCK_EX)) {
    $rawProfile = stream_get_contents($profileLock);
    $profile = $rawProfile !== false && trim($rawProfile) !== '' ? json_decode($rawProfile, true) : null;
    if (!is_array($profile)) {
        $profile = ['version' => 1, 'biome' => 'highlands', 'personalObjectives' => [], 'deployed' => false];
    }
    $profile['campaignId'] = $newGameId;
    $profile['deployed'] = false;
    $profile['rank'] = 'ensign';
    $profile['teamCompleted'] = 0;
    $profile['completedProjects'] = 0;
    $profile['resetAt'] = $nowIso;
    $encodedProfile = json_encode($profile, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($encodedProfile !== false) {
        rewind($profileLock);
        ftruncate($profileLock, 0);
        fwrite($profileLock, $encodedProfile);
        fflush($profileLock);
    }
    flock($profileLock, LOCK_UN);
}
if (is_resource($profileLock)) fclose($profileLock);
$_SESSION['zeknova_user']['officerClass'] = 'ensign';

zeknova_response([
    'ok'      => true,
    'gameId'  => $newGameId,
    'resetAt' => $nowIso,
    'rank'    => 'ensign',
    'completedProjects' => 0,
]);
