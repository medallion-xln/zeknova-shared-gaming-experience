<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

$user = zeknova_require_user();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    zeknova_error('Method not allowed.', 405);
}

$teamCode = zeknova_team_key((string)($_GET['teamCode'] ?? ''));
if ($teamCode !== zeknova_team_key((string)($user['teamCode'] ?? ''))) {
    zeknova_error('You do not have access to this multiplayer room.', 403);
}

$campaignId = preg_replace('/[^a-zA-Z0-9_.:-]/', '', (string)($_GET['campaignId'] ?? 'initial')) ?? 'initial';
if ($campaignId === '') {
    $campaignId = 'initial';
}
$lastRevision = max(0, (int)($_GET['since'] ?? 0));
$maxSeconds = max(1, min(25, (int)($_GET['maxSeconds'] ?? 20)));
$once = (string)($_GET['once'] ?? '') === '1';

// Release the PHP session file lock before streaming so concurrent API requests never block.
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

@set_time_limit($maxSeconds + 5);
ignore_user_abort(false);
header('Content-Type: text/event-stream; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Accel-Buffering: no');

while (ob_get_level() > 0) {
    @ob_end_flush();
}
@ob_implicit_flush(true);

echo "retry: 1500\n\n";
flush();

$roomPath = zeknova_room_path($teamCode);
$deadline = microtime(true) + $maxSeconds;
$lastKeepalive = microtime(true);

while (microtime(true) < $deadline) {
    if (connection_aborted()) {
        break;
    }

    $room = null;
    if (is_file($roomPath)) {
        $handle = @fopen($roomPath, 'rb');
        if (is_resource($handle)) {
            if (@flock($handle, LOCK_SH | LOCK_NB)) {
                $raw = stream_get_contents($handle);
                flock($handle, LOCK_UN);
                if (is_string($raw) && trim($raw) !== '') {
                    $decoded = json_decode($raw, true);
                    if (is_array($decoded)) {
                        $room = $decoded;
                    }
                }
            }
            fclose($handle);
        }
    }

    if (is_array($room)) {
        $revision = (int)($room['revision'] ?? 0);
        $roomGameId = (string)($room['world']['gameId'] ?? 'initial');
        if ($revision > $lastRevision && ($campaignId === 'initial' || $roomGameId === $campaignId)) {
            $payload = [
                'revision' => $revision,
                'campaignId' => $roomGameId,
                'players' => array_values(is_array($room['players'] ?? null) ? $room['players'] : []),
                'world' => is_array($room['world'] ?? null) ? $room['world'] : [],
                'chat' => is_array($room['chat'] ?? null) ? $room['chat'] : ['seq' => 0, 'messages' => []],
            ];
            echo "id: {$revision}\n";
            echo "event: room\n";
            echo 'data: ' . json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n\n";
            flush();
            $lastRevision = $revision;
            $lastKeepalive = microtime(true);
            if ($once) {
                break;
            }
        }
    }

    if ((microtime(true) - $lastKeepalive) >= 5.0) {
        echo ": keepalive\n\n";
        flush();
        $lastKeepalive = microtime(true);
    }

    usleep(250000);
}

echo "event: close\n";
echo 'data: ' . json_encode(['reason' => 'window-complete', 'revision' => $lastRevision], JSON_UNESCAPED_SLASHES) . "\n\n";
flush();
