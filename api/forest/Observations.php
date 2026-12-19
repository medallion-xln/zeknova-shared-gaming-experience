<?php
declare(strict_types=1);

/** Private, bounded receipts. The signed-in session supplies the actor, never an event payload. */
final class Observations
{
    public const COMMUNITY = ['forest'=>['water','research','zek_watershed','zek_grove'],
        'desert'=>['power','water','zek_watershed','commerce'],
        'highlands'=>['communications','defense','zek_beacon','zek_watch'],
        'arctic'=>['habitat','research','university','zek_archive','zek_habitat'],
        'wetlands'=>['water','transit','boat','zek_watershed','zek_transit']];

    // Callers already have the exclusive team lock. All room writes take the
    // team lock first, so a campaign cannot reset or receive a heartbeat here.
    public static function room(string $teamHash, string $campaign): array
    {
        $path = ZEKNOVA_DATA_DIR . '/room-' . $teamHash . '.json';
        if (!is_file($path)) return [];
        $room = json_decode((string)file_get_contents($path),true);
        return ($room['world']['gameId'] ?? 'initial') === $campaign ? ($room ?? []) : [];
    }

    private static function record(array &$stream, string $actor, string $biome, string $kind): void
    {
        $stream['seq'] = ($stream['seq'] ?? 0) + 1;
        $stream['items'][] = ['seq'=>$stream['seq'],'at'=>time(),'key'=>hash('sha256',$actor),
                              'biome'=>$biome,'kind'=>$kind];
    }

    public static function construction(string $teamHash, string $campaign, string $actor, array $shared, array $buildings): array
    {
        $stream = $shared['projectsSeen'] ?? [];
        $new = array_diff_key($buildings,array_flip(array_column($shared['buildings'] ?? [],'id')));
        if (!$new) return $stream;
        $room = self::room($teamHash,$campaign);
        foreach ($new as $id=>$building) {
            if ($building['health'] <= 0) continue;
            // The first authenticated room writer may be a different officer
            // from the first teammate to save the shared projection.
            $origin = $room['world']['buildings'][$id] ?? [];
            $builder = $origin['placedBy'] ?? $actor;
            $biome = zeknova_biome_at((float)($origin['x'] ?? $building['x']));
            $type = $origin['type'] ?? $building['type'];
            $kind = in_array($type,self::COMMUNITY[$biome],true) ? 'priority' : 'build';
            self::record($stream,(string)$builder,$biome,$kind);
        }
        return $stream;
    }

    // Called only for newly accepted relation events. Discard text and delta
    // magnitude so neither a claimed reputation nor a forged name is persisted.
    public static function relation(array &$room, string $actor, string $client, array $event): void
    {
        $player = $room['players'][$client] ?? null;
        if (($player['userId'] ?? null) !== $actor) return;
        $trust = (float)($event['trustDelta'] ?? 0);
        $tension = (float)($event['tensionDelta'] ?? 0);
        if (!is_finite($trust) || !is_finite($tension) || (!$trust && !$tension)) return;
        $reason = is_string($event['reason'] ?? null) ? $event['reason'] : '';
        // Construction has its own credited receipt. Shared Guardian rewards
        // also reduce tension, but do not describe a personal field decision.
        if ($reason === 'A sacred ZekNovan tree was felled' || str_ends_with($reason,' completed') || str_ends_with($reason,' defeated')) return;
        $kind = match(true) {
            $reason === 'Officer harvested timber' && $tension === 1.0 => 'harvest',
            $trust < 0 || $tension > 0 => 'conflict',
            default => 'aid',
        };
        $room['fieldSignals'] ??= [];
        $stream = &$room['fieldSignals'];
        self::record($stream,$actor,zeknova_biome_at($player['x']),$kind);
        if (count($stream['items']) > 512) array_shift($stream['items']);
    }

    public static function pending(array $cursors, array $shared, array $room): array
    {
        $pending = [];
        foreach (['projects'=>$shared['projectsSeen'] ?? [], 'field'=>$room['fieldSignals'] ?? []] as $source=>$stream) {
            if (($stream['seq'] ?? 0) <= $cursors[$source]) continue;
            foreach ($stream['items'] as $event) {
                if ($event['seq'] > $cursors[$source]) $pending[] = $event + ['source'=>$source];
            }
        }
        usort($pending,static fn($a,$b)=>$a['at'] <=> $b['at']);
        return $pending;
    }
}
