<?php
declare(strict_types=1);

/**
 * ZGE platform router (reversible).
 *
 * Default (no query string): serve the engine-first platform shell.
 * Explicit game launch and recognized legacy game flags serve index.html.
 * Marketing and unrelated parameters leave the platform entry unchanged.
 *
 * Rollback to the pre-ZGE-19 game-first entry:
 *   git checkout index.php
 */
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('X-ZekNova-Build: 2026-07-18-auth64');
$legacyFlags = ['v', 'demo', 'mission', 'boss', 'safe', 'webgl', 'qaRank', 'worldclaw',
    'quality', 'gameMode', 'mode', 'zge', 'construction', 'legacySave', 'assetCache',
    'assetCacheMB', 'present', 'neural', 'inference', 'captureFps', 'mockLatency',
    'captureProfile', 'rerender', 'sentinelCollector', 'wasm', 'studio'];
$isGame = ($_GET['game'] ?? null) === 'zeknova'
    || count(array_intersect($legacyFlags, array_keys($_GET))) > 0;

header('X-ZGE-Entry: ' . ($isGame ? 'game' : 'platform'));

$entry = $isGame
    ? __DIR__ . '/index.html'
    : __DIR__ . '/platform/index.html';

readfile($entry);
