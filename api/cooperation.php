<?php
declare(strict_types=1);

/** Signals share the room lock and heartbeat; clients cannot supply identity/time. */
function zeknova_team_signals(array &$room, array $input, array $user, int $now): array
{
    $signals = is_array($room['signals'] ?? null) ? $room['signals'] : [];
    $signals = array_filter($signals, static fn($signal): bool => is_array($signal) && (int)($signal['expiresAt'] ?? 0) > $now);
    $actor = (string)$user['id'];
    $ping = is_array($input['signal'] ?? null) ? $input['signal'] : null;
    $ack = null;
    $reason = null;
    if ($ping !== null) {
        $id = (string)($ping['id'] ?? '');
        $kind = (string)($ping['kind'] ?? '');
        $x = $ping['x'] ?? null; $z = $ping['z'] ?? null;
        $prior = $signals[$actor] ?? null;
        if (!preg_match('/^[a-zA-Z0-9_-]{1,80}$/', $id) || !in_array($kind, ['rally', 'supplies', 'build', 'defend'], true)
            || !is_numeric($x) || !is_numeric($z) || !is_finite((float)$x) || !is_finite((float)$z)
            || abs((float)$x) > 90 || abs((float)$z) > 90) {
            $reason = 'invalid-signal';
        } elseif (is_array($prior) && ($prior['id'] ?? '') === $id) {
            $ack = $id;
        } elseif (is_array($prior) && $now - (int)$prior['createdAt'] < 5) {
            $reason = 'signal-cooldown';
        } else {
            $signals[$actor] = ['id'=>$id, 'kind'=>$kind, 'x'=>(float)$x, 'z'=>(float)$z,
                'userId'=>$actor, 'displayName'=>substr((string)$user['displayName'], 0, 80),
                'createdAt'=>$now, 'expiresAt'=>$now + 90];
            $ack = $id;
        }
    }
    $room['signals'] = array_slice($signals, -64, null, true);
    return ['ack'=>$ack, 'reason'=>$reason, 'signals'=>array_values($room['signals'])];
}

/** A shared starter objective, derived from living, connected room structures. */
function zeknova_first_outpost(array $buildings): array
{
    $alive = array_values(array_filter($buildings, static fn($b): bool => is_array($b) && (float)($b['health'] ?? 1000) > 0));
    $ofType = static fn(string $type): array => array_values(array_filter($alive, static fn($b): bool => ($b['type'] ?? '') === $type));
    $near = static function(array $a, array $sources, float $range): bool {
        foreach ($sources as $b) if (hypot((float)($a['x'] ?? 0) - (float)($b['x'] ?? 0), (float)($a['z'] ?? 0) - (float)($b['z'] ?? 0)) <= $range) return true;
        return false;
    };
    $power = $ofType('power');
    $water = array_values(array_filter($ofType('water'), static fn($b): bool => $near($b, $power, 30)));
    $relay = array_values(array_filter($ofType('communications'), static fn($b): bool => $near($b, $power, 30)));
    $defense = array_values(array_filter($ofType('defense'), static fn($b): bool => $near($b, $power, 30) && $near($b, $relay, 36)));
    $steps = ['power'=>count($power) > 0, 'water'=>count($water) > 0, 'relay'=>count($relay) > 0, 'defense'=>count($defense) > 0];
    $contributors = [];
    foreach ([...$power, ...$water, ...$relay, ...$defense] as $b) if (!empty($b['placedBy'])) $contributors[(string)$b['placedBy']] = true;
    return ['id'=>'first-outpost', 'steps'=>$steps, 'complete'=>!in_array(false, $steps, true), 'contributors'=>count($contributors)];
}
