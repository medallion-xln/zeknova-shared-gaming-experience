<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/team-summary.php';
zeknova_require_user();

$rows = [];
foreach (glob(ZEKNOVA_DATA_DIR . '/team-*.json') ?: [] as $path) {
    $json = file_get_contents($path);
    $save = $json !== false ? json_decode($json, true) : null;
    if (!is_array($save)) continue;
    $row = zeknova_leaderboard_row($save);
    if ($row !== null) $rows[] = $row;
    foreach ($save['archives'] ?? [] as $name) {
        if (!is_string($name) || !preg_match('/^archive-[0-9a-f]{32}\.json$/D', $name)) continue;
        $archive = json_decode((string)file_get_contents(ZEKNOVA_DATA_DIR . '/' . $name), true);
        if (is_array($archive) && ($entry = zeknova_leaderboard_row($archive))) $rows[] = $entry;
    }
}

usort($rows, static fn(array $a, array $b): int => ($b['score'] <=> $a['score']) ?: strcmp($b['updatedAt'], $a['updatedAt']) ?: strcmp($a['teamCode'], $b['teamCode']));
zeknova_response(['leaderboard' => array_slice($rows, 0, 100)]);
