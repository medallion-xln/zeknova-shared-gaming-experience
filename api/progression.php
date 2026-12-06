<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

$user = zeknova_require_user();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'POST'], true)) {
    zeknova_error('Method not allowed.', 405);
}

$teamCode = zeknova_team_key((string)($user['teamCode'] ?? ''));
$userId = (string)($user['id'] ?? '');
require_once __DIR__ . '/world-generation.php';
[$generationLock, $shared] = world_open($teamCode);
if ($method === 'POST') {
    $input = zeknova_json_input();
    world_expect($shared, $input);
}
$path = zeknova_profile_path($teamCode, $userId);
$profile = world_json($path);
if (!$profile) {
    $profile = [
        'version' => 1,
        'rank' => 'ensign',
        'biome' => 'highlands',
        'personalObjectives' => [],
        'teamCompleted' => 0,
        'deployed' => false,
    ];
}

if (($profile['generation'] ?? null) !== $shared['generation'] &&
    (isset($shared['resetAt']) || (isset($shared['legacyReset']) && !world_after_legacy_reset($profile, $shared['legacyReset'])))) {
    $profile['teamCompleted'] = 0;
}
$profile['generation'] = $shared['generation'];
if ($method === 'POST') {
    $set = array_fill_keys(array_map('strval', is_array($profile['personalObjectives'] ?? null) ? $profile['personalObjectives'] : []), true);
    foreach (($input['personalObjectives'] ?? []) as $objective) {
        $clean = preg_replace('/[^a-zA-Z0-9_.:-]/', '', (string)$objective) ?? '';
        if ($clean !== '' && strlen($clean) <= 100) $set[$clean] = true;
    }
    $profile['personalObjectives'] = array_slice(array_keys($set), 0, 100);
    // Mission progress is REPORTED progress, not a high-water mark. This used to
    // be max(stored, incoming), so it could only ever rise: a player who reset
    // the campaign posted teamCompleted=0 and the server kept the old number,
    // which then re-issued the old rank on the next sync.
    $profile['teamCompleted'] = max(0, min(12, (int)($input['teamCompleted'] ?? 0)));
    if (!empty($input['deployed'])) $profile['deployed'] = true;
    $profile['biome'] = 'highlands';
}

$personalCount = count($profile['personalObjectives'] ?? []);
$teamCompleted = (int)($profile['teamCompleted'] ?? 0);

/**
 * Rank is earned from STANDING INFRASTRUCTURE, and it is lost with it.
 *
 * It used to be derived from $teamCompleted — missions the CLIENT said it had
 * finished — which made rank a claim the client could make about itself rather
 * than a fact about the planet. Combined with the high-water mark above, rank
 * could only ever go up: destroying every structure, or resetting the world,
 * left a Captain in command of an empty planet.
 *
 * The building list is read from the team's own save, so this is computed from
 * what the server has persisted, not from anything the request supplies.
 * Missions completed is still tracked and returned for the HUD; it just no
 * longer decides the rank.
 */
$rank = zeknova_rank_for_infrastructure(zeknova_standing_projects($teamCode));
$profile['completedProjects'] = zeknova_standing_projects($teamCode);
$profile['rank'] = $rank;
$profile['updatedAt'] = gmdate('c');

world_publish($path, $profile);

$_SESSION['zeknova_user']['officerClass'] = $rank;
$_SESSION['zeknova_user']['biome'] = $profile['biome'];

zeknova_response([
    'ok' => true,
    'rank' => $rank,
    'biome' => $profile['biome'],
    'personalObjectives' => array_values($profile['personalObjectives']),
    'personalCount' => $personalCount,
    'teamCompleted' => $teamCompleted,
    'deployed' => !empty($profile['deployed']),
    'next' => $rank === 'captain' ? null : [
        'rank' => $rank === 'lieutenant' ? 'captain' : 'lieutenant',
        'missions' => $rank === 'lieutenant' ? 8 : 4,
        'personal' => $rank === 'lieutenant' ? 8 : 4,
    ],
]);
