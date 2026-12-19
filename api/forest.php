<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/forest/Store.php';

$user = zeknova_require_user();
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') zeknova_error('Method not allowed.', 405);
$input = zeknova_json_input();
$command = $input['ford'] ?? null;
if (array_key_exists('ford',$input)) {
    if (!is_array($command) || !AmberFord::validCommand($command)) zeknova_error('Invalid field objective.',422);
    unset($input['ford']);
}
$keys = ['campaignId','officerId','campaignTeam'];
if (array_diff(array_keys($input), $keys) || array_diff($keys, array_keys($input)) ||
    count(array_filter($input, 'is_string')) !== 3) zeknova_error('Only campaign identity is accepted.', 422);
$team = zeknova_team_key((string)$user['teamCode']);
$path = zeknova_save_path($team);
$lock = campaign_lock($path, LOCK_EX);
$shared = campaign_read($path);
campaign_check($shared, $input, $user);
try {
    $result = forest_update_locked(hash('sha256', $team), $shared, time(), (string)$user['id'], $command);
} catch (Throwable $error) {
    error_log('World checkpoint unavailable: ' . $error->getMessage());
    zeknova_error('Civilization reports unavailable. Previous checkpoint preserved.', 503);
}
zeknova_response($result);
