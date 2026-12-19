<?php
declare(strict_types=1);

/** The planet has one clock. The four new economies operate on NPC stocks only. */
final class Civilizations
{
    private const INITIAL = [
        'desert' => ['population'=>10,'water'=>48,'sun'=>18,'ore'=>20,'glass'=>4,'shipments'=>0],
        'highlands' => ['population'=>7,'charge'=>40,'integrity'=>85,'panes'=>1,'coverage'=>12,'forecasts'=>0],
        'arctic' => ['population'=>6,'heat'=>60,'cores'=>3,'warning'=>0,'records'=>0,'surveys'=>0],
        'wetlands' => ['population'=>9,'flood'=>44,'purity'=>62,'fish'=>30,'charts'=>0,'exports'=>0],
    ];
    private const OPENING = [
        'desert'=>'Sunvault’s kiln guild struck a seam of mineral sand between the dunes.',
        'highlands'=>'The Stormwatch surveyors raised their first antenna on the crest.',
        'arctic'=>'The Stillwater archivists sealed the first ice core in a heated vault.',
        'wetlands'=>'Reedhaven’s boat crews reopened the old tidal nursery.',
    ];
    private const WEATHER = [
        'desert'=>['Twin suns','Clear','Dust storm','Twin suns','Cool dusk','Clear'],
        'highlands'=>['Clear','Thunderstorm','Low cloud','Clear','Crosswind','Thunderstorm'],
        'arctic'=>['Snow','Aurora','Clear','Whiteout','Snow','Clear'],
        'wetlands'=>['Mist','Rain','High tide','Downpour','Ebb tide','Clear'],
    ];
    private const LINKS = [
        'desert'=>['wells'=>['water','zek_watershed'],'mirrors'=>['power'],'assay'=>['research']],
        'highlands'=>['batteries'=>['power'],'repeaters'=>['communications','zek_beacon'],'bracing'=>['defense','zek_watch']],
        'arctic'=>['heaters'=>['power'],'library'=>['research','zek_archive','university'],'shelter'=>['habitat','zek_habitat']],
        'wetlands'=>['filters'=>['water','zek_watershed'],'reeds'=>['zek_grove','research'],'ferries'=>['transit','zek_transit','boat']],
    ];

    public static function support(array $buildings): array
    {
        $sites = [];
        foreach ($buildings as $b) {
            if (!is_array($b) || ($b['health'] ?? 1000) <= 0) continue;
            $sites[zeknova_biome_at((float)($b['x'] ?? 0))][] = $b['type'];
        }
        $links = [];
        foreach (self::LINKS as $id=>$options) {
            foreach ($options as $key=>$types) {
                $links[$id][$key] = (bool)array_intersect($types, $sites[$id] ?? []);
            }
        }
        return $links;
    }

    public static function weather(string $id, int $seed, int $tick): string
    {
        $phase = hexdec(substr(hash('sha256', "$id/$seed"), 0, 6));
        $slot = $phase + intdiv($tick, 12) + intdiv($tick, 72) * 5;
        return self::WEATHER[$id][$slot % 6];
    }

    public static function found(array $forest, array $links): array
    {
        $regions = [];
        foreach (self::INITIAL as $id=>$initial) {
            $regions[$id] = $initial + [
                'founded'=>$forest['tick'], 'tick'=>$forest['tick'], 'territory'=>1,
                'weather'=>self::weather($id, $forest['seed'], $forest['tick']),
                'support'=>$links[$id], 'events'=>[],
            ];
            self::log($regions[$id], self::OPENING[$id]);
        }
        return $regions;
    }

    public static function validate(array $regions, int $tick): void
    {
        if (count($regions) !== count(self::INITIAL)) throw new RuntimeException('Incomplete planet');
        foreach (self::INITIAL as $id=>$initial) {
            $s = $regions[$id] ?? [];
            if (($s['tick'] ?? null) !== $tick || !is_array($s['events'] ?? null) ||
                !is_array($s['support'] ?? null) || !in_array($s['weather'] ?? null, self::WEATHER[$id], true) ||
                ($s['founded'] ?? -1) !== ($regions['desert']['founded'] ?? null) ||
                $s['founded'] > $tick || ($s['territory'] ?? 0) < 1 || $s['territory'] > 6) {
                throw new RuntimeException("Invalid $id clock or state");
            }
            foreach (array_keys($initial + ['founded'=>0,'territory'=>0]) as $key) {
                if (!is_int($s[$key] ?? null) || $s[$key] < 0) throw new RuntimeException("Invalid $id stock");
            }
            foreach (self::LINKS[$id] as $key=>$_) {
                if (!is_bool($s['support'][$key] ?? null)) throw new RuntimeException("Invalid $id support");
            }
        }
    }

    private static function log(array &$s, string $message): void
    {
        $s['events'][] = ['tick'=>$s['tick'], 'text'=>$message];
        if (count($s['events']) > 64) array_shift($s['events']);
    }

    private static function expand(array &$s, int $arrivals, string $event): void
    {
        $s['territory']++;
        $s['population'] += $arrivals;
        self::log($s, $event);
    }

    // Kilns shut down in dust storms or when potable water runs low. Cooling
    // and smelting compete for the same water that the guild needs to survive.
    private static function desert(array &$s, int $age): void
    {
        $p = $s['support'];
        $storm = $s['weather'] === 'Dust storm';
        $sun = $storm ? 0 : ($s['weather'] === 'Twin suns' ? 4 : 1) + (int)$p['mirrors'];
        $s['sun'] = min(100, $s['sun'] + $sun);
        $s['water'] = min(100, $s['water'] + (int)$p['wells'] + ($s['weather']==='Cool dusk' ? 2 : 0));
        if ($age % 3 !== 0) return;
        if ($storm) {
            if ($age % 12 === 0) self::log($s, 'Dust shutters closed. The guild banked the kiln fires.');
            return;
        }
        if ($s['water'] < 20) {
            $s['water'] += 4;
            return;
        }
        $s['ore'] = min(90, $s['ore'] + ($p['assay'] ? 5 : 3));
        if ($s['sun'] >= 6 && $s['ore'] >= 4 && $s['glass'] < 60) {
            $s['ore'] -= 4;
            $s['sun'] -= 6;
            $s['water'] -= 2;
            $s['glass'] += $p['assay'] ? 3 : 2;
        }
        if ($age % 48 === 0 && $s['glass'] >= 12 && $s['territory'] < 6) {
            $s['glass'] -= 12;
            self::expand($s, 3, 'Glaziers fitted a new district with solar roofs. Three apprentices moved in.');
        }
    }

    // Storms recharge the network while eroding relay integrity. Imported
    // glass permits faster repairs. Without it crews can still patch a tower.
    private static function highlands(array &$s, int $age): void
    {
        $p = $s['support'];
        $storm = $s['weather'] === 'Thunderstorm';
        $s['charge'] = min(100, $s['charge'] + ($storm ? 6 : 1) + (int)$p['batteries']);
        if ($age % 3 !== 0) return;
        $s['integrity'] -= $storm ? ($p['bracing'] ? 4 : 8) : 1;
        if ($s['integrity'] < 55) {
            if ($s['panes']) {
                $s['panes']--;
                $s['integrity'] += 36;
                self::log($s, 'A crew restored the ridge relay with Sunvault glass.');
            } else {
                $s['integrity'] += 11;
                $s['charge'] = max(0, $s['charge'] - 5);
            }
        } elseif ($s['charge'] >= 6) {
            $s['charge'] -= 6;
            $s['coverage'] = min(100, $s['coverage'] + ($p['repeaters'] ? 8 : 5));
        }
        if ($age % 36 === 0 && $s['coverage'] >= 35 && $s['integrity'] >= 60 && $s['territory'] < 6) {
            $s['coverage'] -= 25;
            self::expand($s, 2, 'Surveyors linked a new ridge station. Two operators took the watch.');
        }
    }

    // During a whiteout, keeping the vault warm takes priority over research.
    private static function arctic(array &$s, int $age): void
    {
        $p = $s['support'];
        $storm = $s['weather'] === 'Whiteout';
        $loss = $storm ? ($s['warning'] > 0 ? 2 : 4) : 1;
        $s['warning'] = max(0, $s['warning'] - 1);
        $s['heat'] = max(0, min(100, $s['heat'] - $loss + (int)$p['heaters'] + ($s['weather']==='Aurora' ? 3 : 0)));
        if ($s['heat'] < 28 || $storm) {
            $s['heat'] = min(100, $s['heat'] + 3 + (int)$p['shelter']);
            if ($age % 12 === 0) self::log($s, 'Archivists suspended drilling to protect the heated vault.');
            return;
        }
        if ($age % 6 === 0) $s['cores'] = min(24, $s['cores'] + 2);
        if ($age % 12 !== 0 || $s['cores'] < 2) return;
        $s['cores'] -= 2;
        $s['records'] += $p['library'] ? 3 : 2;
        if ($s['records'] >= 6 * $s['territory'] && $s['territory'] < 6) {
            self::expand($s, $p['shelter'] ? 2 : 1, 'A new archive wing opened to house the recovered climate record.');
        }
    }

    // Tide gates use upstream forecasts. At flood stage all available crews
    // divert water. Expansion pauses until nursery stock recovers.
    private static function wetlands(array &$s, int $age): void
    {
        $p = $s['support'];
        $delta = match($s['weather']) {
            'Downpour'=>5, 'High tide'=>3, 'Rain'=>1, 'Ebb tide'=>-4, default=>-1,
        };
        if ($delta > 0 && $s['charts'] > 0) {
            $delta -= 2;
            $s['charts']--;
        }
        $s['flood'] = max(10, min(100, $s['flood'] + $delta));
        if ($age % 3 !== 0) return;
        $diverting = $s['flood'] >= 70;
        if ($diverting) {
            $s['flood'] -= 16;
            $s['purity'] = max(20, $s['purity'] - 4);
            if ($age % 12 === 0) self::log($s, 'Boat crews diverted the surge into an overflow marsh.');
        } else {
            $s['purity'] = min(100, $s['purity'] + ($p['filters'] ? 4 : 2));
        }
        $s['fish'] = max(8, min(90, $s['fish'] + ($s['purity'] >= 55 ? 1 : -1) + (int)$p['reeds']));
        if (!$diverting && $age % 60 === 0 && $s['fish'] >= 34 && $s['purity'] >= 60 && $s['territory'] < 6) {
            $s['fish'] -= 14;
            self::expand($s, 4, 'Four boatwrights settled a new channel and stocked its reed nursery.');
        }
    }

    // Resolve aid after every region has acted. Imports become useful on the
    // next step regardless of the order in which districts were evaluated.
    private static function exchange(array &$r, int $age): void
    {
        $d = &$r['desert'];
        $h = &$r['highlands'];
        $a = &$r['arctic'];
        $w = &$r['wetlands'];
        if ($age % 36 === 0 && $d['glass'] >= 6 && $d['weather'] !== 'Dust storm') {
            $d['glass'] -= 6;
            $d['shipments']++;
            $h['panes'] = min(18, $h['panes'] + 3);
            self::log($d, 'A caravan carried six solar panels to the Stormwatch relay crews.');
        }
        if ($age % 24 === 0 && $h['coverage'] >= 20 && $h['integrity'] >= 55) {
            $h['coverage'] -= 10;
            $h['forecasts']++;
            $a['warning'] = 24;
            self::log($h, 'A two-hour storm forecast reached Stillwater’s ice crews.');
        }
        if ($age % 72 === 0 && $a['records'] >= ($a['surveys'] + 1) * 3) {
            $a['surveys']++;
            $w['charts'] = min(48, $w['charts'] + 24);
            self::log($a, 'Archivists sent a meltwater chart to Reedhaven’s gatekeepers.');
        }
        if ($age % ($w['support']['ferries'] ? 24 : 48) === 0 && $w['purity'] >= 65 && $w['flood'] < 70) {
            $w['purity'] -= 10;
            $w['exports']++;
            $d['water'] = min(100, $d['water'] + 16);
            self::log($w, 'A barge took clean water upriver to Sunvault’s reservoirs.');
        }
    }

    public static function step(array &$regions, array $forest, bool $caravan): void
    {
        $age = $forest['tick'] - $regions['desert']['founded'];
        foreach ($regions as $id=>&$s) {
            $s['tick'] = $forest['tick'];
            $s['weather'] = self::weather($id, $forest['seed'], $forest['tick']);
        }
        unset($s);
        self::desert($regions['desert'], $age);
        self::highlands($regions['highlands'], $age);
        self::arctic($regions['arctic'], $age);
        self::wetlands($regions['wetlands'], $age);
        if ($caravan) {
            $regions['wetlands']['purity'] = min(100, $regions['wetlands']['purity'] + 6);
            self::log($regions['wetlands'], 'Mossreach sent fresh charcoal for the water filters.');
        }
        if ($age % 12 === 0) self::exchange($regions, $age);
    }

    private static function nextCheck(array $s, int $period): string
    {
        $steps = $period - ($s['tick'] - $s['founded']) % $period;
        $minutes = intdiv($steps * ForestSimulation::STEP, 60);
        return ($minutes >= 60 ? intdiv($minutes, 60) . 'h ' : '') . ($minutes % 60) . 'm';
    }

    public static function goal(string $id, array $s): string
    {
        return match($id) {
            'desert'=>match(true) {
                $s['weather']==='Dust storm'=>'Keep the kilns sealed until the dust clears',
                $s['water']<20=>'Refill the cisterns before smelting',
                $s['territory']<6 && $s['glass']<12=>'Reserve 12 glass for the next district',
                $s['territory']<6=>'Fit solar roofs · next check in ' . self::nextCheck($s, 48),
                default=>'Ship solar glass to Stormwatch',
            },
            'highlands'=>match(true) {
                $s['integrity']<60=>'Repair the storm relays',
                $s['charge']<6=>'Charge the relay batteries',
                $s['territory']<6 && $s['coverage']<35=>'Reach 35% coverage to link another station',
                $s['territory']<6=>'Link a ridge station · next check in ' . self::nextCheck($s, 36),
                default=>'Keep Stillwater ahead of the storm',
            },
            'arctic'=>match(true) {
                $s['weather']==='Whiteout'||$s['heat']<28=>'Keep the archive warm during the freeze',
                $s['territory']<6=>'Recover ' . (6 * $s['territory']) . ' records to open the next vault',
                default=>'Chart meltwater for Reedhaven',
            },
            'wetlands'=>match(true) {
                $s['flood']>=70=>'Divert floodwater into the marsh',
                $s['purity']<60=>'Rebuild the reed filters',
                $s['territory']<6 && $s['fish']<34=>'Raise 34 fish to stock the next nursery',
                $s['territory']<6=>'Stock a nursery · next check in ' . self::nextCheck($s, 60),
                default=>'Send clean water to Sunvault',
            },
        };
    }
}
