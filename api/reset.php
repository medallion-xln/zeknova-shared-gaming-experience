<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/world-generation.php';

$user = zeknova_require_user();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') zeknova_error('Method not allowed.', 405);
$input = zeknova_json_input();
$team = $user['teamCode'];
[$lock, $shared] = world_open($team);
$expected = $input['expectedGeneration'] ?? $_SERVER['HTTP_X_ZEKNOVA_GENERATION'] ?? null;
$id = $input['operationId'] ?? null;
if ($id !== null && (!is_string($id) || strlen($id) > 128 || $id === '')) zeknova_error('Invalid reset operation ID.', 422);
$receipts = $shared['resetReceipts'] ?? [];
$previous = is_string($expected) ? ($receipts[$expected] ?? $shared['lastReset'] ?? []) : [];
if ($id !== null && $expected !== null && ($previous['generation'] ?? null) === $expected &&
    ($previous['operationId'] ?? null) === $id && ($previous['officer'] ?? null) === $user['id']) {
    zeknova_response($previous['receipt']);
}
world_expect($shared, $input);
$next = bin2hex(random_bytes(16));
$now = gmdate('c');
$archives = $shared['archives'] ?? [];
if (isset($shared['summary'])) {
    $archive = world_personal_snapshot(world_path(zeknova_personal_save_path($team, $user['id']), $shared), $shared);
    $archive['summary'] = $shared['summary'];
    $archive['shared'] = $shared;
    unset($archive['shared']['archives'], $archive['shared']['lastReset'], $archive['shared']['resetReceipts']);
    $archive['archivedAt'] = $now;
    $archive['archivedGameId'] = $shared['generation'];
    $name = 'archive-' . $next . '.json';
    world_publish(ZEKNOVA_DATA_DIR . '/' . $name, $archive);
    $archives[] = $name;
}
$receipt = ['ok'=>true,'gameId'=>$next,'generation'=>$next,'rank'=>'ensign','completedProjects'=>0,'resetAt'=>$now];
if ($id !== null) $receipts[$expected] = ['generation'=>$expected,'operationId'=>$id,'officer'=>$user['id'],'receipt'=>$receipt];
world_publish(zeknova_save_path($team), [
    'version'=>2,'generation'=>$next,'revision'=>0,'buildings'=>[],'worldProgress'=>[],
    'summary'=>zeknova_team_summary($user, []),'updatedAt'=>$now,'resetAt'=>$now,'archives'=>$archives,
    'resetReceipts'=>$receipts,
]);
$_SESSION['zeknova_user']['officerClass'] = 'ensign';
zeknova_response($receipt);
