<?php
declare(strict_types=1);

/** One council per simulation hour. Only NPC inventories enter the market. */
final class Diplomacy
{
    private const NAMES = [
        'forest'=>'Mossreach', 'desert'=>'Sunvault', 'highlands'=>'Stormwatch',
        'arctic'=>'Stillwater', 'wetlands'=>'Reedhaven',
    ];
    // Export, protected reserve, local need, preferred supplier, severe weather.
    private const MARKET = [
        'forest'=>['food',40,'water','wetlands','Dry'],
        'desert'=>['glass',12,'water','wetlands','Dust storm'],
        'highlands'=>['charge',12,'integrity','desert','Thunderstorm'],
        'arctic'=>['cores',4,'heat','highlands','Whiteout'],
        'wetlands'=>['fish',34,'purity','forest','Downpour'],
    ];
    private const PASSES = [
        'Amber Ford'=>['forest','desert'],
        'Sunspire Pass'=>['desert','highlands'],
        'Frostline Ridge'=>['highlands','arctic'],
        'Thaw Basin'=>['arctic','wetlands'],
    ];
    private const SAMPLE = ['trials'=>0,'wins'=>0,'value'=>0];
    private const BOND = ['trust'=>40,'deals'=>0,'allied'=>false,'lastDeal'=>0];

    public static function create(int $tick): array
    {
        $world = ['started'=>$tick,'tick'=>$tick,'agents'=>[],'bonds'=>[],'passes'=>[],'events'=>[]];
        foreach (self::NAMES as $id=>$_) {
            $peers = array_fill_keys(array_diff(array_keys(self::NAMES), [$id]), self::SAMPLE);
            $world['agents'][$id] = ['calm'=>$peers,'strain'=>$peers,'last'=>null];
            foreach ($peers as $other=>$_peer) {
                $world['bonds'][self::pair($id,$other)] = self::BOND;
            }
        }
        foreach (self::PASSES as $name=>$neighbors) {
            $world['passes'][$name] = ['neighbors'=>$neighbors,'owner'=>null,'held'=>0];
        }
        return $world;
    }

    private static function pair(string $a, string $b): string
    {
        return $a < $b ? "$a/$b" : "$b/$a";
    }

    private static function log(array &$w, string $a, string $b, string $kind, string $text): void
    {
        $w['events'][] = ['tick'=>$w['tick'],'parties'=>[$a,$b],'kind'=>$kind,'text'=>$text];
        if (count($w['events']) > 96) array_shift($w['events']);
    }

    private static function supply(string $id, array $city): int
    {
        [$good,$reserve] = self::MARKET[$id];
        return max(0, $city[$good] - $reserve);
    }

    private static function context(string $id, array $city): string
    {
        [,,$need,,$hazard] = self::MARKET[$id];
        return $city[$need] < 45 || $city['weather'] === $hazard ? 'strain' : 'calm';
    }

    // Contextual upper confidence bound. Try every supplier, then balance
    // realized value against uncertainty. Integer estimates survive JSON replay.
    private static function choose(array $memory, int $seed, int $tick, string $id, ?array $plan): string
    {
        $total = array_sum(array_column($memory,'trials'));
        $best = -INF;
        foreach ($memory as $peer=>$sample) {
            $n = $sample['trials'];
            $score = $n ? $sample['value'] + 36 * sqrt(log(1 + $total) / $n) : 1000;
            if ($peer === ($plan['target'] ?? null)) {
                $score += $plan['policy']==='commerce' ? 20 : 10;
                if ($plan['outlook']==='build') $score += 4;
            }
            $score += hexdec(substr(hash('sha256', "$seed/$tick/$id/$peer"),0,5)) / 1048576;
            if ($score > $best) {
                $best = $score;
                $selected = $peer;
            }
        }
        return $selected;
    }

    // Local markets convert imports to usable supplies. Specialties and
    // shared routes give more per unit, with no overflow beyond local capacity.
    private static function redeem(array &$city, string $id, string $from, int $units, bool $allied): int
    {
        [,,$need,$preferred] = self::MARKET[$id];
        $gain = min(100 - $city[$need], $units * (2 + (int)$allied + 2 * (int)($preferred === $from)));
        $city[$need] += $gain;
        return $gain;
    }

    private static function negotiate(array &$w, array &$cities, string $a, string $b, string $context, ?array $strategy): void
    {
        $agent = &$w['agents'][$a];
        $bond = &$w['bonds'][self::pair($a,$b)];
        $buyer = &$cities[$a];
        $seller = &$cities[$b];
        [$give] = self::MARKET[$a];
        [$take] = self::MARKET[$b];
        $buyerStock = self::supply($a,$buyer);
        $sellerStock = self::supply($b,$seller);
        $urgent = $context === 'strain';
        $ask = $urgent ? 2 : 1;
        $offer = $urgent && $buyerStock >= 2 ? 2 : 1;
        $scarce = $sellerStock < 5 || self::context($b,$seller) === 'strain';
        $localAccess = ($strategy['leaders'][$b] ?? null) === $a;
        $price = $ask + (int)$scarce - (int)($bond['allied'] || $localAccess || self::MARKET[$b][3] === $a);
        $cost = max($offer,$price);
        $counter = $cost > $offer;
        $limit = $offer + (int)($urgent || $buyerStock >= 8 || self::MARKET[$a][3] === $b);
        $ok = $sellerStock >= $ask && $buyerStock >= $cost && $cost <= $limit;
        $names = self::NAMES[$a] . ' → ' . self::NAMES[$b];
        if ($ok) {
            $buyer[$give] -= $cost;
            $seller[$take] -= $ask;
            $gain = self::redeem($buyer,$a,$b,$ask,$bond['allied']);
            self::redeem($seller,$b,$a,$cost,$bond['allied']);
            $bond['deals']++;
            $bond['lastDeal'] = $w['tick'];
            $coalition = ($strategy['plans'][$a]['policy'] ?? null) === 'coalition';
            $bond['trust'] = min(100,$bond['trust'] + ($coalition ? 13 : 10));
            $kind = $counter ? 'counter' : 'trade';
            $payment = $cost . ' ' . ($give === 'cores' && $cost === 1 ? 'ice core' : $give);
            $goods = $ask . ' ' . ($take === 'cores' && $ask === 1 ? 'ice core' : $take);
            $terms = $counter ? "Counteroffer accepted at $payment (up from $offer)" : "Exchanged $payment";
            self::log($w,$a,$b,$kind,"$names · $terms for $goods.");
            $reward = min(100, 48 + $gain * 6 - 9 * ($cost - 1));
        } else {
            $reason = $sellerStock < $ask ? "$take held in reserve" :
                ($counter ? "counteroffer of $cost $give declined" : "$give held in reserve");
            self::log($w,$a,$b,'refusal',"$names · No deal. " . ucfirst($reason) . '.');
            $bond['trust'] = max(0,$bond['trust'] - 4);
            $reward = 0;
        }
        $sample = &$agent[$context][$b];
        $sample['trials']++;
        $sample['wins'] += (int)$ok;
        // After the first five samples, newer outcomes carry 20% weight.
        $sample['value'] += (int)round(($reward - $sample['value']) / min(5,$sample['trials']));
        $agent['last'] = ['context'=>$context,'partner'=>$b,'reward'=>$reward,'tick'=>$w['tick']];
    }

    private static function allies(array $w, string $id): int
    {
        $n = 0;
        foreach ($w['bonds'] as $pair=>$bond) {
            if ($bond['allied'] && in_array($id,explode('/',$pair),true)) $n++;
        }
        return $n;
    }

    private static function treaties(array &$w): void
    {
        foreach ($w['bonds'] as $pair=>&$bond) {
            [$a,$b] = explode('/',$pair);
            $idle = $w['tick'] - $bond['lastDeal'];
            if ($idle >= 48 && $bond['trust'] > 40) $bond['trust'] -= 2;
            $names = self::NAMES[$a] . ' and ' . self::NAMES[$b];
            if ($bond['allied'] && ($bond['trust'] < 48 || $idle >= 96)) {
                $bond['allied'] = false;
                $bond['trust'] = min(50,$bond['trust']);
                $reason = $idle >= 96 ? 'eight hours without trade' : 'a loss of trust';
                self::log($w,$a,$b,'split',"$names ended their alliance after $reason.");
            } elseif (!$bond['allied'] && $idle === 0 && $bond['trust'] >= 68 && $bond['deals'] >= 3 &&
                      self::allies($w,$a) < 2 && self::allies($w,$b) < 2) {
                $bond['allied'] = true;
                self::log($w,$a,$b,'alliance',"$names signed a pact to share trade routes and frontier yields.");
            }
        }
    }

    private static function borders(array &$w, array &$cities, int $hour, int $seed, ?array $strategy, ?array &$ford): void
    {
        foreach ($w['passes'] as $name=>&$pass) {
            [$a,$b] = $pass['neighbors'];
            $bond = &$w['bonds'][self::pair($a,$b)];
            $owner = $pass['owner'];
            $crossing = $ford !== null && $name==='Amber Ford';
            $ballot = $crossing && ($ford['active']['deadline'] ?? null)===$w['tick']
                ? AmberFord::ballot($ford,$cities,$bond,$strategy) : null;
            $sharing = $crossing && $ford['sharedUntil']>$w['tick'];
            $protected = $owner && $bond['allied'];
            $scores = $bids = [];
            if ($hour % 3 === 0 && !$protected && !$sharing) {
                foreach ([$a,$b] as $id) {
                    $city = $cities[$id];
                    $plan = $strategy['plans'][$id] ?? null;
                    $limit = ($plan['policy'] ?? null)==='frontier' ? 4 : 3;
                    $bid = min(self::supply($id,$city),self::context($id,$city)==='strain' ? 1 : $limit);
                    if (!$bid && empty($ballot['bonus'][$id])) continue;
                    $bids[$id] = $bid;
                    $fatigue = $id === $owner ? min(6,$pass['held']) : 0;
                    $tie = hexdec(substr(hash('sha256', "$seed/$hour/$name/$id"),0,4)) / 65536;
                    $guard = ($plan['outlook'] ?? null)==='conflict' || ($plan['rivals'] ?? 0)>0;
                    $scores[$id] = 2 * $bid + ($bid ? self::allies($w,$id) + (int)$guard : 0) + $tie - $fatigue + ($ballot['bonus'][$id] ?? 0);
                }
                if ($scores) {
                    arsort($scores);
                    $winner = array_key_first($scores);
                    $good = self::MARKET[$winner][0];
                    $cities[$winner][$good] -= $bids[$winner];
                    $pass['held'] = $winner === $owner ? $pass['held'] + 1 : 1;
                    $pass['owner'] = $winner;
                    if ($owner !== $winner) {
                        if ($owner) $bond['trust'] = max(0,$bond['trust'] - 12);
                        $action = $owner ? ' took ' . $name . ' from ' . self::NAMES[$owner] : ' claimed ' . $name;
                        $cost = $bids[$winner] ? ' by spending ' . $bids[$winner] . ' ' . $good : ' with field support';
                        self::log($w,$a,$b,'border',self::NAMES[$winner] . $action . $cost . '.');
                    }
                }
            }
            if ($ballot) AmberFord::resolve($ford,$ballot,$scores,$pass['owner'],$protected);
            if (!$pass['owner'] && !$sharing) continue;
            foreach ([$a,$b] as $id) {
                if ($id !== $pass['owner'] && !$bond['allied'] && !$sharing) continue;
                $need = self::MARKET[$id][2];
                $cities[$id][$need] = min(100,$cities[$id][$need] + 3);
            }
        }
    }

    public static function step(array &$w, array &$forest, array &$regions, ?array $strategy=null, ?array &$ford=null): void
    {
        $w['tick'] = $forest['tick'];
        $age = $w['tick'] - $w['started'];
        if ($age % 12 !== 0) return;
        $hour = intdiv($age,12);
        $cities = ['forest'=>&$forest];
        foreach (self::NAMES as $id=>$_) {
            if ($id !== 'forest') $cities[$id] = &$regions[$id];
        }
        // Rotate who has first access to reserves. A city without surplus waits.
        $ids = array_keys(self::NAMES);
        $met = [];
        for ($i=0;$i<count($ids);$i++) {
            $id = $ids[($hour+$i) % count($ids)];
            if (!self::supply($id,$cities[$id])) continue;
            $context = self::context($id,$cities[$id]);
            // A counteroffer already gives the other party its turn on this route.
            $available = array_diff_key($w['agents'][$id][$context],$met[$id] ?? []);
            if (!$available) continue;
            $plan = $strategy['plans'][$id] ?? null;
            $peer = self::choose($available,$forest['seed'],$w['tick'],$id,$plan);
            $met[$peer][$id] = true;
            self::negotiate($w,$cities,$id,$peer,$context,$strategy);
        }
        self::borders($w,$cities,$hour,$forest['seed'],$strategy,$ford);
        self::treaties($w);
    }

    public static function validate(array $w, int $tick): void
    {
        $check = static function(bool $valid): void {
            if (!$valid) throw new RuntimeException('Damaged diplomacy checkpoint');
        };
        $range = static fn($n,$max) => is_int($n) && $n >= 0 && $n <= $max;
        $check(($w['tick'] ?? null) === $tick && $range($w['started'] ?? null,$tick));
        $hours = intdiv($tick - $w['started'],12);
        $empty = self::create($w['started']);
        foreach (['agents','bonds','passes'] as $key) {
            $check(is_array($w[$key] ?? null) && array_keys($w[$key]) === array_keys($empty[$key]));
        }
        foreach ($w['agents'] as $id=>$agent) {
            $total = 0;
            foreach (['strain','calm'] as $context) {
                $check(is_array($agent[$context] ?? null) &&
                    array_keys($agent[$context]) === array_keys($empty['agents'][$id][$context]));
                foreach ($agent[$context] as $sample) {
                    $check($range($sample['trials'] ?? null,$hours) &&
                        $range($sample['wins'] ?? null,$sample['trials']) && $range($sample['value'] ?? null,100));
                    $total += $sample['trials'];
                }
            }
            $check($total <= $hours && array_key_exists('last',$agent));
            $last = $agent['last'];
            if (!$total) {
                $check($last === null);
            } else {
                $check(in_array($last['context'] ?? null,['strain','calm'],true) &&
                    !empty($agent[$last['context']][$last['partner'] ?? '']['trials']) &&
                    $range($last['reward'] ?? null,100) && $range($last['tick'] ?? null,$tick));
            }
        }
        foreach ($w['bonds'] as $bond) {
            $check(is_bool($bond['allied'] ?? null) && $range($bond['trust'] ?? null,100) &&
                $range($bond['lastDeal'] ?? null,$tick) && $range($bond['deals'] ?? null,$hours));
        }
        foreach ($w['passes'] as $name=>$pass) {
            $check(($pass['neighbors'] ?? null) === self::PASSES[$name] && array_key_exists('owner',$pass) &&
                in_array($pass['owner'],[null,...$pass['neighbors']],true) && $range($pass['held'] ?? null,$hours));
        }
        $check(is_array($w['events'] ?? null) && count($w['events']) <= 96);
        foreach ($w['events'] as $event) {
            $check($range($event['tick'] ?? null,$tick) && is_string($event['text'] ?? null) &&
                is_string($event['kind'] ?? null) && is_array($event['parties'] ?? null) &&
                count($event['parties']) === 2 && !array_diff($event['parties'],array_keys(self::NAMES)));
        }
    }
}
