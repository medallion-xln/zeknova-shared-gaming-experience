<?php
declare(strict_types=1);
// One independent sweep. Safe to run from cron or beside the development server.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../api/bootstrap.php';
require_once __DIR__ . '/../api/forest/Store.php';
$start = hrtime(true);
$report = ['worlds'=>0, 'ticks'=>0, 'busy'=>0, 'failures'=>0, 'overdue'=>0, 'maxLagSeconds'=>0];
foreach (glob(ZEKNOVA_DATA_DIR . '/forest-*.json') ?: [] as $checkpoint) {
    if (!preg_match('/^forest-([0-9a-f]{64})\.json$/D', basename($checkpoint), $m)) continue;
    $teamPath = ZEKNOVA_DATA_DIR . '/team-' . $m[1] . '.json';
    $lock = fopen($teamPath . '.lock', 'c+');
    try {
        if (!$lock) throw new RuntimeException('Lock unavailable');
        if (!flock($lock, LOCK_EX | LOCK_NB)) { $report['busy']++; continue; }
        $result = forest_update_locked($m[1], forest_read($teamPath), time());
        $lag = $result['serverTime'] - $result['nextTickAt'];
        if ($lag >= 0) $report['overdue']++;
        $report['maxLagSeconds'] = max($report['maxLagSeconds'],$lag);
        $report['worlds']++;
        $report['ticks'] += $result['advanced'];
    } catch (Throwable $error) {
        $report['failures']++;
        fwrite(STDERR, 'World ' . substr($m[1], 0, 8) . ': ' . $error->getMessage() . PHP_EOL);
    } finally {
        if ($lock) fclose($lock);
    }
}
$report['elapsedMs'] = (int)round((hrtime(true)-$start)/1000000);
echo json_encode($report) . PHP_EOL;
exit($report['failures'] ? 1 : 0);
