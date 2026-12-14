<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

// Each signed-in campaign launch gets its own narrow, in-memory game session.
// This endpoint never accepts game commands and grants no server write access.
$user = zeknova_require_user();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') zeknova_error('Method not allowed.', 405);
header('Cache-Control: private, no-store');
$setting = getenv('ZEKNOVA_SENTINEL_R1');
$enabled = $setting === '1' || ($setting === false && ZEKNOVA_ENVIRONMENT === 'local');
if (!$enabled) zeknova_response(['tier'=>'R0', 'reason'=>'server-disabled']);

$root = dirname(__DIR__);
$policyFile = __DIR__ . '/sentinel-policy.php';
$policy = is_readable($policyFile) ? require $policyFile : null;
if (!is_array($policy) || !isset($policy['docs/SENTINEL_PRIME_R1_AUTHORIZATION_MANIFEST.md'],
    $policy['src/game/sentinel-v3/UtilityOrders.js'], $policy['src/game/sentinel-v3/nine.js'],
    $policy['src/game/sentinel-v3/UtilityPlanner.js'], $policy['src/game/sentinel-v3/Utilities.js'],
    $policy['src/game/sentinel-v3/worker.js'], $policy['src/game/sentinel-v3/Campaign.js'], $policy['src/game/SentinelGrid.js'], $policy['src/world/SentinelGridPolicy.js'])) {
    zeknova_response(['tier'=>'R0', 'reason'=>'policy-unavailable']);
}
foreach ($policy as $path=>$pin) {
    $file = $root . '/' . $path;
    if (!is_readable($file) || !hash_equals($pin, (string)hash_file('sha256', $file))) {
        zeknova_response(['tier'=>'R0', 'reason'=>'runtime-mismatch']);
    }
}
$team = zeknova_team_key((string)$user['teamCode']);
$path = zeknova_save_path($team);
$lock = campaign_lock($path, LOCK_SH);
$campaign = campaign_read($path);
zeknova_response([
    'tier'=>'R1_LIMITED', 'scope'=>'zeknova-world-v1', 'v3Scope'=>'utility-build-once-v1',
    'officerId'=>(string)$user['id'], 'teamCode'=>(string)$user['teamCode'],
    'campaignId'=>$campaign['campaignId'] ?? 'initial',
    'sessionId'=>bin2hex(random_bytes(16)),
    'manifestHash'=>$policy['docs/SENTINEL_PRIME_R1_AUTHORIZATION_MANIFEST.md'],
]);
