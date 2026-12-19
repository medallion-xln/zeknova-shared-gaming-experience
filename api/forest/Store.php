<?php
declare(strict_types=1);
require_once __DIR__ . '/Simulation.php';
require_once __DIR__ . '/Civilizations.php';
require_once __DIR__ . '/Diplomacy.php';
require_once __DIR__ . '/Strategy.php';
require_once __DIR__ . '/AmberFord.php';

/** Both the scheduler and the authenticated endpoint hold team-*.json.lock
 * exclusively through this transaction. The Forest never writes a player save. */
function forest_read(string $path): array
{
    if (!is_file($path)) return [];
    $data = json_decode((string)file_get_contents($path), true, 64, JSON_THROW_ON_ERROR);
    if (!is_array($data) || !$data) throw new RuntimeException('Unreadable Forest input');
    return $data;
}

function forest_write(string $path, array $record): void
{
    $json = json_encode($record, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $tmp = $path . '.' . bin2hex(random_bytes(8)) . '.tmp';
    try {
        if (file_put_contents($tmp, $json, LOCK_EX) !== strlen($json) ||
            !chmod($tmp, 0640) || !rename($tmp, $path)) {
            throw new RuntimeException('Could not commit Forest checkpoint');
        }
    } finally {
        if (is_file($tmp)) unlink($tmp);
    }
}

function forest_update_locked(string $teamHash, array $shared, int $now, ?string $officer = null, ?array $command = null): array
{
    $path = ZEKNOVA_DATA_DIR . '/forest-' . $teamHash . '.json';
    $saved = forest_read($path);
    $id = $shared['campaignId'] ?? 'initial';
    $support = ForestSimulation::support($shared['buildings'] ?? []);
    $links = Civilizations::support($shared['buildings'] ?? []);
    if ($saved) {
        $s = $saved['state'] ?? null;
        if (($s['version'] ?? null) !== 1 || !is_string($s['campaignId'] ?? null) ||
            !is_array($saved['visits'] ?? null) || !is_array($s['events'] ?? null) ||
            !is_array($s['support'] ?? null) || !is_string($s['weather'] ?? null)) {
            throw new RuntimeException('Unsupported Forest checkpoint');
        }
        foreach (['tick','epoch','seed','population','territory','food','timber','water','wildlife','canopy','deliveries'] as $key) {
            if (!is_int($s[$key] ?? null) || $s[$key] < 0) throw new RuntimeException('Invalid Forest checkpoint');
        }
    }
    $diplomacy = $strategy = $ford = null;
    $enabled = getenv('ZK_AMBER_FORD') !== '0';
    if (!$saved || $s['campaignId'] !== $id) {
        // A team reset is a new generation, including all briefing cursors.
        $seed = hexdec(substr(hash('sha256', $teamHash . ':' . $id), 0, 7));
        $s = ForestSimulation::create($id, $now, $seed, $support);
        $visits = [];
        $regions = Civilizations::found($s, $links);
    } else {
        $visits = $saved['visits'];
        if (($saved['planetVersion'] ?? null) === 5) {
            $ford = $saved['ford'] ?? [];
            AmberFord::validate($ford,$s['tick'],$saved['diplomacy']['started'] ?? 0);
        } elseif (array_key_exists('ford',$saved)) {
            throw new RuntimeException('Unexpected Amber Ford data');
        }
        if (in_array($saved['planetVersion'] ?? null,[4,5],true)) {
            $strategy = $saved['strategy'] ?? [];
            Strategy::validate($strategy,$s['tick']);
        } elseif (array_key_exists('strategy',$saved)) {
            throw new RuntimeException('Unexpected strategy data');
        }
        if (in_array($saved['planetVersion'] ?? null,[3,4,5],true)) {
            $diplomacy = $saved['diplomacy'] ?? [];
            Diplomacy::validate($diplomacy,$s['tick']);
        } elseif (array_key_exists('diplomacy',$saved)) {
            throw new RuntimeException('Unexpected diplomacy data');
        }
        // A v1 Forest checkpoint remains the canonical clock. Grow the other
        // settlements from this checkpoint without rewriting its history.
        if (!array_key_exists('planetVersion', $saved) && !array_key_exists('regions', $saved)) {
            $regions = Civilizations::found($s, $links);
        } else {
            if (!in_array($saved['planetVersion'] ?? null,[2,3,4,5],true)) throw new RuntimeException('Unsupported planet');
            $regions = $saved['regions'] ?? [];
            Civilizations::validate($regions, $s['tick']);
        }
    }

    $diplomacy ??= Diplomacy::create($s['tick']);
    $strategy ??= Strategy::create($s['tick']);
    $ford ??= AmberFord::create($s['tick']);
    $room = Observations::room($teamHash,$id);
    $pending = Observations::pending($strategy['cursors'],$shared,$room);
    $cursor = 0;
    $observe = static function(int $until) use (&$strategy,$pending,&$cursor): void {
        while (isset($pending[$cursor]) && $pending[$cursor]['at'] <= $until) {
            Strategy::observe($strategy,$pending[$cursor++]);
        }
    };
    $start = $s['tick'];
    $step = static function(array &$forest, bool $caravan) use (&$regions,&$diplomacy,&$strategy,$observe,&$ford,$enabled): void {
        // Events at the exact tick boundary belong to the following interval.
        $observe($forest['epoch'] + $forest['tick']*ForestSimulation::STEP - 1);
        Civilizations::step($regions, $forest, $caravan);
        AmberFord::advance($ford,$forest,$regions['desert'],$diplomacy['started'],$enabled);
        Diplomacy::step($diplomacy, $forest, $regions, $strategy, $ford);
        Strategy::step($strategy,$diplomacy,$forest,$regions);
    };
    // A newly saved outpost cannot retroactively irrigate a long outage.
    if ($support !== $s['support'] || $links !== array_map(fn($r) => $r['support'], $regions)) {
        $change = min($now, strtotime($shared['updatedAt'] ?? '') ?: $now);
        ForestSimulation::advance($s, $change, $step);
        if ($s['epoch'] + ($s['tick'] + 1) * ForestSimulation::STEP > $change) {
            $s['support'] = $support;
            foreach ($links as $region=>$services) $regions[$region]['support'] = $services;
        }
    }
    $limit = $s['epoch'] + ($start + ForestSimulation::MAX_STEPS) * ForestSimulation::STEP;
    ForestSimulation::advance($s, min($now, $limit), $step);
    $next = $s['epoch'] + ($s['tick'] + 1) * ForestSimulation::STEP;
    $observe(min($now,$next-1));
    $action = null;
    if ($command !== null && $officer !== null) {
        $action = $next <= $now ? 'catchup' : AmberFord::act($ford,$s,$regions['desert'],$strategy,$room,$officer,$now,$command);
    }
    $previous = null;
    if ($officer !== null) {
        $key = hash('sha256', $officer);
        $previous = $visits[$key] ?? null;
        if ($next > $now) {
            $visits[$key] = array_intersect_key($s, array_flip(['tick','territory','population','canopy','deliveries']));
            // Keep a small per-officer cursor even after the event feed rolls over.
            $visits[$key]['council'] = [
                'deals'=>array_map(static fn($bond)=>$bond['deals'],$diplomacy['bonds']),
                'allies'=>array_keys(array_filter($diplomacy['bonds'],static fn($bond)=>$bond['allied'])),
                'owners'=>array_map(static fn($pass)=>$pass['owner'],$diplomacy['passes']),
            ];
            foreach ($regions as $region=>$city) {
                $visits[$key]['regions'][$region] = array_intersect_key($city,
                    array_flip(['tick','territory','population','shipments','forecasts','surveys','exports']));
            }
        }
    }
    $record = ['state'=>$s, 'visits'=>$visits, 'planetVersion'=>5, 'ford'=>$ford, 'strategy'=>$strategy, 'regions'=>$regions, 'diplomacy'=>$diplomacy];
    if ($record !== $saved) forest_write($path, $record);
    $view = $officer !== null ? Strategy::report($strategy,$officer,$s['seed']) : null;
    unset($s['seed']);
    $s['goal'] = ForestSimulation::goal($s);
    foreach ($regions as $region=>$city) $regions[$region]['goal'] = Civilizations::goal($region, $city);
    $fordView = $officer !== null ? AmberFord::report($ford,$officer,$enabled) : null;
    return ['forest'=>$s,'ford'=>$fordView,'action'=>$action, 'strategy'=>$view, 'regions'=>$regions, 'diplomacy'=>$diplomacy, 'previous'=>$previous, 'serverTime'=>$now, 'nextTickAt'=>$next,
            'stepSeconds'=>ForestSimulation::STEP, 'advanced'=>$s['tick'] - $start];
}
