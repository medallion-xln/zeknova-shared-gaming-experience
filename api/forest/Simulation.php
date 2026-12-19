<?php
declare(strict_types=1);

/** Fixed steps use server time only. All stocks and projects belong to the NPC settlement. */
final class ForestSimulation
{
    public const STEP = 300;
    public const DAY = 288;
    public const MAX_STEPS = self::DAY * 30;

    public static function support(array $buildings): array
    {
        $types = [];
        foreach ($buildings as $b) {
            if (!is_array($b) || ($b['health'] ?? 1000) <= 0 ||
                zeknova_biome_at((float)($b['x'] ?? 0)) !== 'forest') continue;
            $types[(string)$b['type']] = true;
        }
        return [
            'irrigation' => isset($types['water']) || isset($types['zek_watershed']),
            'nursery' => isset($types['zek_grove']) || isset($types['research']),
            'trade' => isset($types['commerce']) || isset($types['zek_market']) || isset($types['communications']),
            'housing' => isset($types['habitat']) || isset($types['zek_habitat']),
        ];
    }

    public static function create(string $campaignId, int $now, int $seed, array $support): array
    {
        $s = [
            'version'=>1, 'campaignId'=>$campaignId, 'epoch'=>$now, 'seed'=>$seed, 'tick'=>0,
            'population'=>8, 'territory'=>1, 'food'=>36, 'timber'=>16, 'water'=>42,
            'canopy'=>63, 'wildlife'=>14, 'deliveries'=>0, 'support'=>$support,
            'weather'=>self::weather($seed, 0), 'events'=>[],
        ];
        self::event($s, 'The first eight settlers established Mossreach.');
        return $s;
    }

    public static function weather(int $seed, int $tick): string
    {
        // A shuffled six-hour cycle guarantees both rainfall and dry spells.
        $hour = intdiv($tick, 12);
        $offset = ($seed + intdiv($hour, 6) * 5) % 6;
        return ['Rain','Mist','Clear','Rain','Clear','Dry'][($hour + $offset) % 6];
    }

    private static function event(array &$s, string $text): void
    {
        $s['events'][] = ['tick'=>$s['tick'], 'text'=>$text];
        if (count($s['events']) > 64) array_shift($s['events']);
    }

    private static function beds(array $s): int
    {
        return 6 + 4 * $s['territory'] + ($s['support']['housing'] ? 4 : 0);
    }

    public static function goal(array $s): string
    {
        if ($s['water'] < 15) return 'Replenish water reserves';
        if ($s['food'] < 20) return 'Rebuild the food supply';
        if ($s['territory'] < 6) return $s['timber'] < 20 ? 'Gather 20 timber for the next district' : 'Open the next district';
        if ($s['population'] < self::beds($s)) return 'Welcome new settlers';
        return $s['canopy'] <= 48 ? 'Restore the canopy' : 'Supply the next caravan';
    }

    private static function step(array &$s): void
    {
        $tick = ++$s['tick'];
        $support = $s['support'];
        $s['weather'] = self::weather($s['seed'], $tick);
        $rain = $s['weather'] === 'Rain';
        $dry = $s['weather'] === 'Dry';
        $water = $rain ? 5 : ($dry ? -3 : -1);
        $s['water'] = max(0, min(100, $s['water'] + $water + (int)$support['irrigation']));

        // Forage and collect deadfall. With low reserves, leave the canopy to recover.
        $demand = (int)ceil($s['population'] / 8);
        $yield = $s['water'] < 15 ? 1 : 2 + intdiv($s['territory'], 2);
        $s['food'] = max(0, min(120, $s['food'] + $yield - $demand));
        if ($tick % 3 === 0) {
            $growth = ($rain ? 3 : ($dry ? -2 : 0)) + (int)$support['nursery'];
            if ($s['canopy'] > 48 && $s['timber'] < 90) {
                $s['timber'] += 2;
                $growth--;
            } else if ($s['canopy'] <= 48) {
                $growth += 2;
            }
            $s['canopy'] = max(20, min(100, $s['canopy'] + $growth));
            $capacity = intdiv($s['canopy'], 3) + ($dry ? -4 : 3);
            $s['wildlife'] += $capacity <=> $s['wildlife'];
        }
        if ($tick % 12 !== 0) return;

        $hours = intdiv($tick, 12);
        if ($hours % 4 === 0 && $s['territory'] < 6 && $s['timber'] >= 20 && $s['food'] >= 20) {
            $s['timber'] -= 20;
            $s['food'] -= 10;
            $s['territory']++;
            $site = [2=>'the river path', 3=>'the fern terraces', 4=>'the upper grove',
                     5=>'the ridge trail', 6=>'the north lookout'][$s['territory']];
            self::event($s, "Settlers opened $site and built a new bark house.");
        }
        $beds = self::beds($s);
        if ($hours % 3 === 0 && $s['population'] < $beds && $s['food'] >= 35 && $s['water'] >= 12) {
            $arrivals = min($beds - $s['population'], $support['housing'] ? 3 : 2);
            $s['population'] += $arrivals;
            $s['food'] -= 8;
            self::event($s, $arrivals === 1 ? 'One settler arrived.' : "$arrivals settlers joined Mossreach.");
        }
        if ($hours % 6 === 0 && $s['food'] >= 60 && $s['timber'] >= 14) {
            $s['food'] -= 12;
            $s['timber'] -= 14;
            $s['water'] = min(100, $s['water'] + ($support['trade'] ? 36 : 18));
            $s['deliveries']++;
            self::event($s, $support['trade'] ? 'Your trade link doubled the caravan’s water delivery.'
                                               : 'A caravan exchanged water for food and timber.');
        }
        if ($s['water'] < 15 && $s['food'] >= 10) {
            $s['food'] -= 6;
            $s['water'] += 16;
            self::event($s, 'Foragers traded provisions for emergency water.');
        }
        if ($hours % 6 === 0) {
            self::event($s, 'Rangers counted ' . $s['wildlife'] . ' animals under ' . $s['canopy'] . '% canopy cover.');
        }
    }

    public static function advance(array &$state, int $now, ?callable $afterStep = null): int
    {
        $due = intdiv(max(0, $now - $state['epoch']), self::STEP);
        $steps = max(0, min(self::MAX_STEPS, $due - $state['tick']));
        for ($i = 0; $i < $steps; $i++) {
            $deliveries = $state['deliveries'];
            self::step($state);
            if ($afterStep) $afterStep($state, $state['deliveries'] > $deliveries);
        }
        return $steps;
    }
}
