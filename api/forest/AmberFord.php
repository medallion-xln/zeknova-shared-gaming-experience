<?php
declare(strict_types=1);

/** All times are world ticks. Only the team checkpoint owns a case and its receipts. */
final class AmberFord
{
    // The work sites follow the northern riverbank, on opposite sides of the
    // Forest / Desert boundary. No bridge or advanced traversal is required.
    public const ROUTES = [
        'forest'=>[[-58,-12,'Survey the damaged bank'],[-69,-18,'Plant the grove']],
        'desert'=>[[-49,-10,'Repair the pump'],[-43,-13,'Escort the cart to the bend'],[-35,-16,'Deliver the water cart']],
        'share'=>[[-58,-12,'Inspect the Forest intake'],[-49,-10,'Inspect the Desert intake'],[-54,-17,'Reconnect the sluice']],
    ];
    private const TOTALS = ['forest'=>0,'desert'=>0,'share'=>0];
    private const EFFECTS = ['grove'=>false,'pump'=>false,'sluice'=>false];

    public static function create(int $tick): array
    {
        return ['tick'=>$tick,'active'=>null,'nextEligible'=>$tick,'sharedUntil'=>0,
                'bank'=>82,'cistern'=>72,'works'=>self::EFFECTS,'history'=>[],'receipts'=>[]];
    }

    public static function advance(array &$ford, array $forest, array $desert, int $councilStart, bool $enabled): void
    {
        $ford['tick'] = $tick = $forest['tick'];
        if (($tick-$desert['founded'])%3 !== 0) return;
        // The exposed ford has its own storage and riverbank canopy. A full
        // city reservoir cannot prevent a local intake drying out in a storm.
        $storm = $desert['weather']==='Dust storm';
        $recharge = ($desert['water']>=35 ? 2 : 0) + (int)$desert['support']['wells'];
        $regrowth = $forest['weather']==='Rain' || $forest['canopy']>=55 ? 1 : 0;
        $ford['cistern'] = max(0,min(100,$ford['cistern'] + ($storm ? -14 : $recharge) +
            (int)$ford['works']['pump'] + 2*(int)($ford['sharedUntil']>$tick)));
        $ford['bank'] = max(0,min(100,$ford['bank'] + ($storm ? -8 : $regrowth) + (int)$ford['works']['grove']));
        if (!$enabled || $ford['active'] || $tick < $ford['nextEligible'] || !$storm ||
            $ford['cistern']>55 || $ford['bank']>75) return;
        $until = 36 - ($tick-$councilStart)%36;
        if ($until < 12) $until += 36;
        $ford['active'] = ['id'=>$tick,'deadline'=>$tick+$until,'extension'=>false,
            'water'=>$ford['cistern'],'canopy'=>$ford['bank'],'totals'=>self::TOTALS,'players'=>[]];
        $ford['nextEligible'] = $tick + 288;
    }

    public static function validate(array $ford, int $tick, int $councilStart): void
    {
        $check = static function(bool $ok): void {
            if (!$ok) throw new RuntimeException('Invalid Amber Ford checkpoint');
        };
        $check(($ford['tick'] ?? -1)===$tick && is_array($ford['history'] ?? null) && count($ford['history'])<=12 &&
            is_array($ford['receipts'] ?? null) && is_int($ford['sharedUntil'] ?? null) &&
            is_int($ford['nextEligible'] ?? null) && array_key_exists('active',$ford));
        foreach (['bank','cistern'] as $field) $check(is_int($ford[$field] ?? null) && $ford[$field]>=0 && $ford[$field]<=100);
        foreach (self::EFFECTS as $k=>$_) $check(is_bool($ford['works'][$k] ?? null));
        foreach ([$ford['history'],$ford['receipts']] as $rows) {
            foreach ($rows as $row) {
                $check(is_int($row['tick'] ?? null) && $row['tick']<=$tick && is_int($row['id'] ?? null) &&
                    is_bool($row['shared'] ?? null) && array_key_exists('owner',$row) &&
                    in_array($row['owner'],[null,'forest','desert'],true) && is_string($row['reason'] ?? null) &&
                    is_array($row['totals'] ?? null));
            }
        }
        foreach ($ford['receipts'] as $key=>$p) {
            $check(preg_match('/^[a-f0-9]{64}$/D',$key)===1 && is_int($p['step'] ?? null) &&
                is_bool($p['partial'] ?? null) && ($p['route']==='pass' || isset(self::ROUTES[$p['route']])));
        }
        $a = $ford['active'];
        if ($a === null) return;
        $check(is_int($a['id'] ?? null) && $a['id']<=$tick && is_int($a['deadline'] ?? null) &&
            $a['deadline']>$tick && ($a['deadline']-$councilStart)%36===0 && is_bool($a['extension'] ?? null) &&
            is_int($a['water'] ?? null) && is_int($a['canopy'] ?? null) && is_array($a['players'] ?? null));
        $totals = self::TOTALS;
        foreach ($a['players'] as $key=>$p) {
            $check(preg_match('/^[a-f0-9]{64}$/D',$key)===1 && is_int($p['step'] ?? null) &&
                ($p['route']==='pass' ? $p['step']===0 : isset(self::ROUTES[$p['route']]) &&
                $p['step']>=1 && $p['step']<=count(self::ROUTES[$p['route']])));
            if ($p['route']!=='pass' && $p['step']===count(self::ROUTES[$p['route']])) $totals[$p['route']]++;
        }
        $check($totals===($a['totals'] ?? null));
    }

    public static function validCommand(array $cmd): bool
    {
        return count($cmd)===4 && is_int($cmd['id'] ?? null) && is_int($cmd['step'] ?? null) &&
            is_string($cmd['clientId'] ?? null) && strlen($cmd['clientId'])<=80 && is_string($cmd['route'] ?? null) &&
            ($cmd['route']==='pass' ? $cmd['step']===0 : isset(self::ROUTES[$cmd['route']][$cmd['step']]));
    }

    public static function act(array &$ford, array &$forest, array &$desert, array &$strategy, array $room,
                               string $officer, int $now, array $cmd): string
    {
        $a = &$ford['active'];
        if (!$a || $cmd['id']!==$a['id']) return 'expired';
        $key = hash('sha256',$officer);
        $route = $cmd['route'];
        $step = $cmd['step'];
        $p = $a['players'][$key] ?? null;
        if ($a['extension'] && !$p) return 'expired';
        if ($p && $p['route']!==$route) return 'committed';
        if ($step < ($p['step'] ?? 0) || ($p && $route==='pass')) return 'duplicate';
        if ($step !== ($p['step'] ?? 0)) return 'order';
        if ($route==='pass') {
            $a['players'][$key] = ['route'=>'pass','step'=>0];
            return 'passed';
        }
        $body = $room['players'][$cmd['clientId']] ?? null;
        if (!$body || $body['userId']!==$officer || $body['health']<=0 ||
            $now-$body['seenAt']>6 || $body['seenAt']>$now) return 'sync';
        [$x,$z] = self::ROUTES[$route][$step];
        if (hypot($x-$body['x'],$z-$body['z'])>5) return 'distance';
        $a['players'][$key] = ['route'=>$route,'step'=>$step+1];
        if ($route==='desert') $ford['works']['pump'] = true;
        if ($step+1<count(self::ROUTES[$route])) return 'saved';
        $a['totals'][$route]++;
        if ($route==='forest') {
            $ford['works']['grove'] = true;
            $ford['bank'] = min(100,$ford['bank']+20);
            $forest['canopy'] = min(100,$forest['canopy']+8);
        } elseif ($route==='desert') {
            $ford['cistern'] = min(100,$ford['cistern']+25);
            $desert['water'] = min(100,$desert['water']+12);
        } else {
            $ford['works']['sluice'] = true;
        }
        foreach ($route==='share' ? ['forest','desert'] : [$route] as $id) {
            Strategy::credit($strategy,$key,$id,'fieldwork');
        }
        return 'completed';
    }

    /** Called after ordinary trade, before the bid. Abstention never changes the simulation. */
    public static function ballot(array &$ford, array $cities, array $bond, array $strategy): array
    {
        $a = $ford['active'];
        $votes = $a['totals'];
        $why = [];
        $accepted = false;
        if ($votes['share']) {
            $consent = ['forest'=>false,'desert'=>false];
            foreach ($a['players'] as $key=>$p) {
                if ($p['route']!=='share' || $p['step']!==count(self::ROUTES['share'])) continue;
                foreach ($consent as $id=>$_) {
                    $trust = $strategy['officers'][$key][$id]['trust'] ?? 50;
                    if ($trust>=45 && ($bond['trust']>=30 || $trust>=70)) $consent[$id] = true;
                }
            }
            foreach (['forest'=>['Mossreach','water',15],'desert'=>['Sunvault','glass',3]] as $id=>[$name,$good,$min]) {
                $stock = $cities[$id][$good];
                if ($stock<$min) $why[] = "$name needed $min $good and had $stock.";
                elseif (!$consent[$id]) $why[] = "$name declined over low trust.";
            }
            $accepted = !$why;
            if ($accepted) {
                $ford['sharedUntil'] = $ford['tick']+36;
                $why[] = 'Both councils approved shared water access for three hours. The holder keeps the crossing.';
            }
        }
        return ['shared'=>$accepted,'why'=>$why,'bonus'=>[
            'forest'=>min(4,2*$votes['forest']),'desert'=>min(4,2*$votes['desert'])]];
    }

    public static function resolve(array &$ford, array $ballot, array $scores, ?string $owner, bool $allied): void
    {
        $a = $ford['active'];
        $tick = $ford['tick'];
        $why = $ballot['why'];
        if (!$ballot['shared']) {
            if ($allied) $why[] = 'The existing alliance protected the crossing. Both settlements share its yield.';
            elseif (!$scores) $why[] = 'Neither side had surplus to bid. Control stayed unchanged.';
            else {
                $parts = [];
                foreach (['forest'=>'Mossreach','desert'=>'Sunvault'] as $id=>$name) {
                    $bonus = $ballot['bonus'][$id];
                    $parts[] = isset($scores[$id]) ? "$name " . round($scores[$id],3) . " (+$bonus field support)" :
                        "$name could not bid without spending reserves";
                }
                $why[] = implode(' · ',$parts) . (count($scores)===1 ? '. Only one side could bid.' :
                    '. Scores include committed supplies, allies, local pressure, fieldwork, holding costs and a seeded tie break.');
            }
        }
        $result = ['id'=>$a['id'],'tick'=>$tick,'owner'=>$owner,'water'=>$a['water'],'canopy'=>$a['canopy'],'shared'=>$ballot['shared'] || $allied,
                   'totals'=>$a['totals'],'reason'=>implode(' ',$why)];
        $ford['history'][] = $result;
        if (count($ford['history'])>12) array_shift($ford['history']);
        $unfinished = [];
        foreach ($a['players'] as $key=>$p) {
            $partial = $p['route']!=='pass' && $p['step']<count(self::ROUTES[$p['route']]);
            if ($partial && !$a['extension']) $unfinished[$key] = $p;
            $ford['receipts'][$key] = $result + $p + ['partial'=>$partial];
        }
        // Carry unfinished work for one more vote, never replay completed votes.
        $ford['active'] = $unfinished ? array_replace($a,[
            'id'=>$tick,'deadline'=>$tick+36,'players'=>$unfinished,'totals'=>self::TOTALS,'extension'=>true,
        ]) : null;
    }

    public static function report(array $ford, string $officer, bool $enabled): array
    {
        $key = hash('sha256',$officer);
        $a = $ford['active'];
        if ($a) {
            $a['mine'] = $a['players'][$key] ?? null;
            $a['eligible'] = !$a['extension'] || isset($a['players'][$key]);
            unset($a['players']);
        }
        return ['tick'=>$ford['tick'],'enabled'=>$enabled,'active'=>$a,'routes'=>self::ROUTES,
                'bank'=>$ford['bank'],'cistern'=>$ford['cistern'],'works'=>$ford['works'],'sharedUntil'=>$ford['sharedUntil'],'nextEligible'=>$ford['nextEligible'],
                'personal'=>$ford['receipts'][$key] ?? null,'last'=>end($ford['history']) ?: null];
    }
}
