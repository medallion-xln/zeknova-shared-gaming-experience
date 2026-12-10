<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';

/**
 * ZekNova — full world reset.
 *
 * This repository had no reset endpoint at all, so "Restart Game" could only
 * ever clear the browser: the team save file and the shared multiplayer room
 * kept every building and every completed mission, and the next load synced
 * them straight back. Clearing the client alone cannot produce a new game
 * while the room world still holds the old buildings.
 *
 * Two files are rewritten under lock:
 *   the team save   — the player's own persisted world
 *   the room world  — the shared world other clients sync from
 *
 * The previous run is archived first, as team-{hash}-run-{gameId}.json, so a
 * restart does not silently delete a completed campaign from the leaderboard.
 */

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
$decodeSave = static function (string $path): array {
    $raw = is_file($path) ? file_get_contents($path) : false;
    $value = $raw === false ? null : json_decode($raw, true);
    return is_array($value) ? $value : [];
};
$shared = $decodeSave($sharedSavePath);
$archive = $decodeSave($savePath);
if (is_array($shared['summary'] ?? null)) $archive['summary'] = $shared['summary'];
if ($archive) {
    $archivePath = ZEKNOVA_DATA_DIR . '/team-' . hash('sha256', $teamCode) . '-run-' . $newGameId . '.json';
    $archive['archivedAt'] = $nowIso;
    $archive['archivedGameId'] = $shared['gameId'] ?? $archive['gameId'] ?? $archive['runId'] ?? null;
    $archived = json_encode($archive, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $archiveTmp = $archivePath . '.tmp-' . bin2hex(random_bytes(4));
    if ($archived === false || file_put_contents($archiveTmp, $archived, LOCK_EX) === false || !rename($archiveTmp, $archivePath)) {
        @unlink($archiveTmp);
        zeknova_error('Unable to archive the previous team run.', 500);
    }
    @chmod($archivePath, 0640);
}

// ── Fresh save ───────────────────────────────────────────────────────────
$lockPath = $savePath . '.lock';
$lock = fopen($lockPath, 'c+');
if ($lock === false || !flock($lock, LOCK_EX)) {
    if (is_resource($lock)) fclose($lock);
    zeknova_error('Unable to lock team world data.', 503);
}

/* The pristine world. Mission progress, boss defeats and buildings are all
   absent rather than zeroed-out-but-present, so nothing can be read back as
   "completed" through a stale key. */
$freshSave = [
    'version'           => 4,
    'gameId'            => $newGameId,
    'runId'             => $newGameId,
    'user'              => $user,
    'buildings'         => [],
    'civilizationScore' => 0,
    'phase'             => 1,
    'missionStats'      => [],
    'worldProgress'     => [
        'harvestedTreeIds'   => [],
        'treeHarvestedAt'    => (object)[],
        'collectedPowerUpIds'=> [],
        'minedRockIds'       => [],
        'rockMinedAt'        => (object)[],
    ],
    'simulation'     => null,
    'indicators'     => null,
    'updatedAt'      => $nowIso,
    'createdAt'      => $nowIso,
    'resetAt'        => $nowIso,
    'previousGameId' => null,
];

$encoded = json_encode($freshSave, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
if ($encoded === false) {
    flock($lock, LOCK_UN);
    fclose($lock);
    zeknova_error('Unable to encode fresh save.', 500);
}
// Write to a temp file and rename: a crash mid-write must not leave a
// half-written save that neither loads nor resets.
$tmp = $savePath . '.tmp-' . bin2hex(random_bytes(4));
if (file_put_contents($tmp, $encoded, LOCK_EX) === false || !rename($tmp, $savePath)) {
    @unlink($tmp);
    flock($lock, LOCK_UN);
    fclose($lock);
    zeknova_error('Unable to persist fresh world.', 500);
}
@chmod($savePath, 0640);
flock($lock, LOCK_UN);
fclose($lock);

// Reset the authoritative shared save projection as well; other officers keep
// their private campaign files, but a deliberate team-world reset removes the
// installations and interactions that are shared by design.
$sharedFresh = json_encode(['version'=>1,'revision'=>1,'buildings'=>[],'worldProgress'=>[
    'harvestedTreeIds'=>[],'treeHarvestedAt'=>(object)[],
    'collectedPowerUpIds'=>[],'minedRockIds'=>[]
],'summary'=>zeknova_team_summary($user, ['civilizationScore'=>0, 'phase'=>1]),'updatedAt'=>$nowIso], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
$sharedTmp = $sharedSavePath . '.tmp-' . bin2hex(random_bytes(4));
if ($sharedFresh === false || file_put_contents($sharedTmp, $sharedFresh, LOCK_EX) === false || !rename($sharedTmp, $sharedSavePath)) {
    @unlink($sharedTmp);
    zeknova_error('Unable to persist the shared team reset.', 500);
}
flock($sharedLock, LOCK_UN);
fclose($sharedLock);

// ── Clear the shared room world so old buildings cannot re-sync ──────────
$roomHandle = fopen($roomPath, 'c+');
if ($roomHandle !== false && flock($roomHandle, LOCK_EX)) {
    $raw  = stream_get_contents($roomHandle);
    $room = $raw !== false && trim($raw) !== '' ? json_decode($raw, true) : null;
    if (!is_array($room)) {
        $room = ['version' => 1, 'revision' => 0, 'players' => [], 'world' => []];
    }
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
