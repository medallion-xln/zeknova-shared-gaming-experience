<?php
declare(strict_types=1);
// Standalone deterministic simulations. No game files or player sessions are opened.
if (PHP_SAPI!=='cli') exit;
require_once __DIR__ . '/../api/forest/Store.php';

function runFord(int $seed, string $route): array
{
    $forest = ForestSimulation::create('balance',0,$seed,ForestSimulation::support([]));
    $regions = Civilizations::found($forest,Civilizations::support([]));
    $world = Diplomacy::create(0);
    $strategy = Strategy::create(0);
    $ford = AmberFord::create(0);
    $results = [];
    $stats = ['disputes'=>0,'leadChanges'=>0,'maxMajorityHours'=>0,'refused'=>0,'shared'=>0];
    $stats['firstHour'] = null;
    $majority = null;
    $hours = 0;
    $step = static function(&$s,$sent) use (&$regions,&$world,&$strategy,&$ford,&$results,&$stats,&$majority,&$hours,$route) {
        $tick=$s['tick'];
        Civilizations::step($regions,$s,$sent);
        AmberFord::advance($ford,$s,$regions['desert'],0,true);
        $before=$strategy['leaders'];
        Diplomacy::step($world,$s,$regions,$strategy,$ford);
        Strategy::step($strategy,$world,$s,$regions);
        if ($tick%12===0) {
            $stats['leadChanges'] += count(array_diff_assoc($before,$strategy['leaders']));
            $counts=array_count_values($strategy['leaders']);
            $leader=max($counts)>=3 ? array_search(max($counts),$counts,true) : null;
            $hours=$leader===null ? 0 : ($leader===$majority ? $hours+1 : 1);
            $majority=$leader;
            $stats['maxMajorityHours']=max($stats['maxMajorityHours'],$hours);
            foreach (array_reverse($world['events']) as $e) {
                if ($e['tick']!==$tick) break;
                if ($e['kind']==='refusal') $stats['refused']++;
            }
        }
        $last=end($ford['history']);
        if ($last && $last['tick']===$tick) {
            $results[$tick]=[$last['owner'],$last['shared']];
            if ($last['shared']) $stats['shared']++;
        }
        if (($ford['active']['id'] ?? -1)!==$tick) return;
        $stats['disputes']++;
        $stats['firstHour'] ??= $tick/12;
        if ($route==='observe') return;
        foreach (AmberFord::ROUTES[$route] as $i=>[$x,$z]) {
            $room=['players'=>['sim'=>['x'=>$x,'z'=>$z,'health'=>100,'seenAt'=>0,'userId'=>'pilot']]];
            $status=AmberFord::act($ford,$s,$regions['desert'],$strategy,$room,'pilot',0,
                ['route'=>$route,'step'=>$i,'id'=>$tick,'clientId'=>'sim']);
            if (!in_array($status,['completed','saved'],true)) throw new RuntimeException($status);
        }
    };
    while (ForestSimulation::advance($forest,90*86400,$step)) {
        AmberFord::validate($ford,$forest['tick'],0);
        Strategy::validate($strategy,$forest['tick']);
        Diplomacy::validate($world,$forest['tick']);
    }
    return [$results,$stats];
}
$report=[];
foreach (range(0,29) as $seed) {
    foreach (['observe','forest','desert','share'] as $choice) {
        [$outcomes,$stats]=runFord($seed,$choice);
        if ($choice==='observe') $baseline=$outcomes;
        $stats['changed']=0;
        $stats['matched']=0;
        foreach ($outcomes as $tick=>$outcome) {
            if (!isset($baseline[$tick])) continue;
            $stats['matched']++;
            if ($outcome!==$baseline[$tick]) $stats['changed']++;
        }
        $report[$choice][]=$stats;
    }
}
foreach ($report as $choice=>$rows) {
    echo $choice, ' ',json_encode([
        'worldsWithCrisis'=>count(array_filter(array_column($rows,'disputes'))),
        'latestFirstHour'=>max(array_column($rows,'firstHour')),
        'disputes'=>array_sum(array_column($rows,'disputes')),
        'shared'=>array_sum(array_column($rows,'shared')),
        'changed'=>array_sum(array_column($rows,'changed')),
        'matched'=>array_sum(array_column($rows,'matched')),
        'regionalLeadChanges'=>array_sum(array_column($rows,'leadChanges')),
        'longestMajorityHours'=>max(array_column($rows,'maxMajorityHours')),
        'refusals'=>array_sum(array_column($rows,'refused')),
    ]),PHP_EOL;
}
