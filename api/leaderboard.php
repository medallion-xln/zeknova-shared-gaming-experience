<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
require_once __DIR__ . '/index-store.php';
zeknova_require_user();

$indexed = zeknova_index_leaderboard(100);
if ($indexed !== null) {
    zeknova_response(['leaderboard' => $indexed]);
}

$rows = [];
foreach (glob(ZEKNOVA_DATA_DIR . '/team-*.json') ?: [] as $path) {
    $json = file_get_contents($path);
    $save = $json !== false ? json_decode($json, true) : null;
    if (!is_array($save)) continue;
    $row = zeknova_leaderboard_row($save);
    if ($row !== null) $rows[] = $row;
}

usort($rows, static fn(array $a, array $b): int => ($b['score'] <=> $a['score']) ?: strcmp($b['updatedAt'], $a['updatedAt']) ?: strcmp($a['teamCode'], $b['teamCode']));
zeknova_response(['leaderboard' => array_slice($rows, 0, 100)]);
