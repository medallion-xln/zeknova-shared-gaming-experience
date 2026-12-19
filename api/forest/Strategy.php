<?php
declare(strict_types=1);
require_once __DIR__ . '/Observations.php';

/** Long-term influence is political. It never transfers a player's land or assets. */
final class Strategy
{
    // Initial partner, favored policy and special advantage.
    private const OPENING = [
        'forest'=>['wetlands','coalition','groves'],
        'desert'=>['highlands','commerce','caravans'],
        'highlands'=>['arctic','frontier','relays'],
        'arctic'=>['forest','coalition','archives'],
        'wetlands'=>['desert','commerce','waterways'],
    ];
    private const TRUST = ['fieldwork'=>6,'priority'=>16,'build'=>8,'aid'=>12,'harvest'=>-2,'conflict'=>-12];
    private const CONTACT = ['trust'=>50,'standing'=>'neutral','count'=>0,
        'weights'=>['build'=>0,'aid'=>0,'harvest'=>0,'conflict'=>0],'recent'=>[]];

    public static function create(int $tick): array
    {
        $s = ['started'=>$tick,'tick'=>$tick,'cursors'=>['projects'=>0,'field'=>0],
              'officers'=>[],'plans'=>[],'leaders'=>[]];
        foreach (self::OPENING as $id=>[$target,$policy,$specialty]) {
            $influence = array_fill_keys(array_keys(self::OPENING),0);
            $influence[$id] = 55;
            $s['leaders'][$id] = $id;
            $s['plans'][$id] = ['target'=>$target,'policy'=>$policy,'specialty'=>$specialty,
                'influence'=>$influence,'review'=>$tick+288,'history'=>[],
                'results'=>['coalition'=>0,'commerce'=>0,'frontier'=>0],'baseline'=>0,
                'advantage'=>false,'outlook'=>'unknown','allies'=>0,'rivals'=>0];
        }
        return $s;
    }

    private static function outlook(array &$s, string $id): void
    {
        $plan = &$s['plans'][$id];
        $plan['allies'] = $plan['rivals'] = 0;
        $weights = self::CONTACT['weights'];
        foreach ($s['officers'] as $contacts) {
            if (!isset($contacts[$id])) continue;
            $memory = $contacts[$id];
            if ($memory['standing'] === 'ally') $plan['allies']++;
            if ($memory['standing'] === 'rival') $plan['rivals']++;
            foreach ($memory['weights'] as $action=>$value) $weights[$action] += $value;
        }
        $plan['outlook'] = array_search(max($weights),$weights,true);
    }

    public static function observe(array &$s, array $event): void
    {
        $source = $event['source'];
        if ($event['seq'] <= $s['cursors'][$source]) return;
        $s['cursors'][$source] = $event['seq'];
        self::credit($s,$event['key'],$event['biome'],$event['kind']);
    }

    public static function credit(array &$s, string $key, string $id, string $kind): void
    {
        $s['officers'][$key][$id] ??= self::CONTACT;
        $m = &$s['officers'][$key][$id];
        // Estimate the next action using exponentially discounted frequencies.
        // A sustained change in conduct can replace an earlier prediction.
        foreach ($m['weights'] as $action=>$weight) $m['weights'][$action] = intdiv(4*$weight,5);
        $category = match($kind) { 'priority'=>'build', 'fieldwork'=>'aid', default=>$kind };
        $m['weights'][$category] += 100;
        $m['count']++;
        $m['trust'] = max(0,min(100,$m['trust'] + self::TRUST[$kind]));
        $m['standing'] = match(true) {
            $m['trust'] >= 70 || ($m['standing']==='ally' && $m['trust']>=60)=>'ally',
            $m['trust'] <= 30 || ($m['standing']==='rival' && $m['trust']<=40)=>'rival',
            default=>'neutral',
        };
        $m['recent'][] = ['tick'=>$s['tick'],'kind'=>$kind,'trust'=>$m['trust'],'standing'=>$m['standing']];
        if (count($m['recent']) > 6) array_shift($m['recent']);
        self::outlook($s,$id);
    }

    private static function bond(array $world, string $a, string $b): array
    {
        return $world['bonds'][$a < $b ? "$a/$b" : "$b/$a"];
    }

    // Every 24 hours score the previous objective, then target a region still
    // outside our coalition. Repeatedly choosing a stalled route has a cost.
    private static function review(array &$plan, string $id, array $leaders, array $world, int $tick): void
    {
        $old = $plan['target'];
        $policy = $plan['policy'];
        $gain = $plan['influence'][$old] - $plan['baseline'];
        $won = $leaders[$old] === $id;
        $reward = $won ? 12 : ($gain >= 15 ? 4 : -10);
        $plan['results'][$policy] = intdiv($plan['results'][$policy]+$reward,2);
        $plan['history'][] = ['tick'=>$tick,'target'=>$old,'policy'=>$policy,'gain'=>$gain,'won'=>$won];
        if (count($plan['history'])>7) array_shift($plan['history']);
        $options = $plan['results'];
        $options[self::OPENING[$id][1]] += 4;
        $options['frontier'] += min(10,5*$plan['rivals']) + ($plan['outlook']==='conflict' ? 7 : 0);
        $options['coalition'] += min(6,3*$plan['allies']) + ($plan['outlook']==='aid' ? 6 : 0);
        if ($plan['outlook']==='harvest') $options['frontier'] += 4;
        if ($plan['outlook']==='build') $options['commerce'] += 6;
        $plan['policy'] = array_search(max($options),$options,true);
        $scores = [];
        foreach ($plan['influence'] as $peer=>$value) {
            if ($peer === $id) continue;
            $link = self::bond($world,$id,$peer);
            $scores[$peer] = intdiv($value,5) + intdiv($link['trust'],10)
                - ($leaders[$peer]===$id ? 50 : 0) - ($peer===$old ? 25 : 0);
            if ($plan['policy']==='coalition' && $link['allied']) $scores[$peer] += 10;
            if ($plan['policy']==='frontier') {
                foreach ($world['passes'] as $pass) {
                    if (in_array($id,$pass['neighbors'],true) && in_array($peer,$pass['neighbors'],true)) $scores[$peer] += 15;
                }
            }
        }
        $plan['target'] = array_search(max($scores),$scores,true);
        $plan['baseline'] = $plan['influence'][$plan['target']];
        $plan['review'] = $tick+288;
    }

    public static function step(array &$s, array $world, array $forest, array $regions): void
    {
        $s['tick'] = $tick = $world['tick'];
        if (($tick-$world['started'])%12 === 0) {
            foreach ($s['plans'] as $id=>&$plan) {
                // Political influence depends on each city's local specialty.
                $plan['advantage'] = match ($id) {
                    'forest'=>$forest['canopy'] >= 55,
                    'desert'=>$regions[$id]['glass'] >= 12,
                    'highlands'=>$regions[$id]['integrity'] >= 70,
                    'arctic'=>$regions[$id]['heat'] >= 45,
                    'wetlands'=>$regions[$id]['purity'] >= 75,
                };
                foreach ($plan['influence'] as $peer=>$value) {
                    if ($peer === $id) {
                        $plan['influence'][$peer] = 55 + min(10,5*$plan['allies']) + 5*(int)$plan['advantage'];
                        continue;
                    }
                    $bond = self::bond($world,$id,$peer);
                    $trade = $bond['lastDeal'] === $tick;
                    $focus = $plan['target'] === $peer;
                    $gain = $trade ? 3 : 0;
                    if ($trade && $plan['policy']==='commerce') $gain++;
                    if ($bond['allied']) $gain += $plan['policy']==='coalition' ? 2 : 1;
                    foreach ($world['passes'] as $pass) {
                        if ($pass['owner']===$id && in_array($peer,$pass['neighbors'],true)) {
                            $gain += $plan['policy']==='frontier' ? 3 : 1;
                        }
                    }
                    if ($gain && $focus) $gain += 1 + (int)$plan['advantage'] + (int)($plan['allies']>0);
                    $plan['influence'][$peer] = min(100,max(0,$value + $gain - ($focus ? 3 : 4)));
                }
            }
            unset($plan);
            foreach ($s['leaders'] as $region=>$incumbent) {
                $winner = $incumbent;
                foreach ($s['plans'] as $id=>$plan) {
                    if ($plan['influence'][$region] > $s['plans'][$winner]['influence'][$region]) $winner = $id;
                }
                $s['leaders'][$region] = $winner;
            }
        }
        foreach ($s['plans'] as $id=>&$plan) {
            if ($tick >= $plan['review']) self::review($plan,$id,$s['leaders'],$world,$tick);
        }
    }

    // No peer identities, individual conduct or internal seed leave the server.
    public static function report(array $s, string $officer, int $seed): array
    {
        $personal = $s['officers'][hash('sha256',$officer)] ?? [];
        $report = ['tick'=>$s['tick'],'leaders'=>$s['leaders'],'plans'=>$s['plans'],'contacts'=>[]];
        foreach (self::OPENING as $id=>$_) {
            $m = $personal[$id] ?? self::CONTACT;
            $weights = $m['weights'];
            unset($m['weights']);
            $m['prediction'] = $m['count'] >= 2 ? array_search(max($weights),$weights,true) : null;
            $m['forecast'] = [];
            if ($m['standing']==='ally') {
                for ($i=1;$i<=3;$i++) {
                    $tick = (intdiv($s['tick'],12)+$i)*12;
                    $m['forecast'][] = ['tick'=>$tick,'weather'=>$id==='forest' ?
                        ForestSimulation::weather($seed,$tick) : Civilizations::weather($id,$seed,$tick)];
                }
            }
            $report['contacts'][$id] = $m;
        }
        return $report;
    }

    public static function validate(array $s, int $tick): void
    {
        $check = static function(bool $ok): void {
            if (!$ok) throw new RuntimeException('Invalid strategy checkpoint');
        };
        $bounded = static fn($n,$max)=>is_int($n) && $n >= 0 && $n <= $max;
        $ids = array_keys(self::OPENING);
        $check(($s['tick'] ?? null)===$tick && $bounded($s['started'] ?? null,$tick) &&
            is_array($s['officers'] ?? null) && array_keys($s['plans'] ?? [])===$ids &&
            array_keys($s['leaders'] ?? [])===$ids);
        foreach (['projects','field'] as $key) $check($bounded($s['cursors'][$key] ?? null,PHP_INT_MAX));
        foreach ($s['plans'] as $id=>$p) {
            $check(is_bool($p['advantage'] ?? null) && isset(self::OPENING[$s['leaders'][$id]],self::OPENING[$p['target']]) && $p['target']!==$id &&
                array_keys($p['results'] ?? [])===['coalition','commerce','frontier'] &&
                isset($p['results'][$p['policy']]) && ($p['specialty'] ?? '')===self::OPENING[$id][2] &&
                $bounded($p['review'] ?? null,$tick+288) && $p['review']>$tick &&
                $bounded($p['baseline'] ?? null,100) && array_keys($p['influence'] ?? [])===$ids &&
                is_array($p['history'] ?? null) && count($p['history'])<=7 &&
                in_array($p['outlook'] ?? null,['unknown','build','aid','harvest','conflict'],true) &&
                $bounded($p['allies'] ?? null,count($s['officers'])) && $bounded($p['rivals'] ?? null,count($s['officers'])));
            foreach ($p['influence'] as $v) $check($bounded($v,100));
            foreach ($p['results'] as $v) $check(is_int($v) && abs($v)<=12);
            foreach ($p['history'] as $entry) $check(isset(self::OPENING[$entry['target']],$p['results'][$entry['policy']]) &&
                $bounded($entry['tick'] ?? null,$tick) && is_bool($entry['won'] ?? null) && is_int($entry['gain'] ?? null));
        }
        foreach ($s['officers'] as $key=>$contacts) {
            $check(is_array($contacts) && preg_match('/^[0-9a-f]{64}$/D',$key)===1);
            foreach ($contacts as $id=>$m) {
                $check(isset(self::OPENING[$id]) && $bounded($m['trust'] ?? null,100) &&
                    in_array($m['standing'] ?? null,['ally','neutral','rival'],true) &&
                    $bounded($m['count'] ?? null,PHP_INT_MAX) && is_array($m['recent'] ?? null) &&
                    count($m['recent'])<=6 && array_keys($m['weights'] ?? [])===array_keys(self::CONTACT['weights']));
                foreach ($m['weights'] as $v) $check($bounded($v,500));
                foreach ($m['recent'] as $entry) $check(isset(self::TRUST[$entry['kind']]) &&
                    $bounded($entry['tick'] ?? null,$tick) && $bounded($entry['trust'] ?? null,100));
            }
        }
    }
}
