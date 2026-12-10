<?php
declare(strict_types=1);

require_once __DIR__.'/ForestEncounter.php';
require_once __DIR__.'/CampaignRun.php';

/** Game-specific, request-driven simulation. No client positions, clocks or rewards. */
final class AuthorityFailure extends RuntimeException
{
    public function __construct(public readonly string $reason, public readonly int $status = 422) { parent::__construct($reason); }
}

final class WorldAuthority
{
    public const PROTOCOL = 'zeknova.authority.v1';
    public const TICK_MS = 50;
    public const HISTORY = 128;
    public static function fail(string $reason, int $status = 422): never { throw new AuthorityFailure($reason, $status); }
    public static function keys(array $value, array $allowed): void {
        if (array_diff(array_keys($value), $allowed)) self::fail('unknown-field');
    }
    public static function integer(mixed $value, int $min, int $max): int {
        if (!is_int($value) || $value < $min || $value > $max) self::fail('invalid-integer');
        return $value;
    }
    public static function layout(): array {
        return ['id'=>'outpost-calibration-v1','min'=>-12,'max'=>12,'y'=>40,'radius'=>0.45,
            'speed'=>4,'sprintSpeed'=>6.2,'acceleration'=>12,'tickMs'=>self::TICK_MS,
            'obstacles'=>[['minX'=>-1,'maxX'=>1,'minZ'=>2,'maxZ'=>5]],
            'stations'=>['west'=>['x'=>-4,'z'=>0], 'east'=>['x'=>4,'z'=>0]],'stationRadius'=>1];
    }
    public static function create(string $worldId, ?array $campaign = null): array {
        $world = ['schema'=>1,'worldId'=>$worldId,'epoch'=>bin2hex(random_bytes(16)),'version'=>0,'players'=>[],
            'objective'=>$campaign!==null||str_starts_with($worldId,'forest-')?ForestEncounter::initial($worldId):['id'=>'relay-calibration','stations'=>[],'complete'=>false], 'events'=>[]];
        if ($campaign !== null) $world['campaign']=$campaign;
        return $world;
    }
    public static function publicPlayer(array $p): array {
        return array_intersect_key($p, array_flip(['id','displayName','x','z','vx','vz','seq','credits','timber','iron','rewardGranted','hp','hits','rescues','lastShot','shotX','shotZ','shotHit','lastDash','dashAt','fireAt','immuneUntil']));
    }
    public static function event(array &$world, array $ids): void {
        $world['version']++;
        $players=[]; foreach (array_unique($ids) as $id) $players[$id]=self::publicPlayer($world['players'][$id]);
        $world['events'][]=['version'=>$world['version'],'players'=>$players,'objective'=>$world['objective']];
        $world['events']=array_slice($world['events'],-self::HISTORY);
    }
    public static function join(array &$world, string $id, string $userId, string $name, string $sessionHash, float $now): array {
        if (!isset($world['players'][$id])) {
            if (count($world['players']) >= 16) self::fail('world-full',429);
            $world['players'][$id]=['id'=>$id,'userId'=>$userId,'displayName'=>substr($name,0,80),
                'x'=>0.0,'z'=>0.0,'vx'=>0.0,'vz'=>0.0,'seq'=>0,'credits'=>0,'rewardGranted'=>false,
                'clockMs'=>$now,'creditMs'=>0.0,'receipts'=>[]];
            if(ForestEncounter::active($world))$world['players'][$id]=array_replace($world['players'][$id],ForestEncounter::officer(count($world['players'])-1));
        }
        $p=&$world['players'][$id];
        if ($p['userId']!==$userId) self::fail('identity-mismatch',403);
        $token=bin2hex(random_bytes(32));
        $p['auth']=['sessionHash'=>$sessionHash,'tokenHash'=>hash('sha256',$token),'expiresMs'=>$now+900000];
        // A reload/renewal never banks offline time or resets durable sequences/rewards.
        $p['clockMs']=$now; $p['creditMs']=0.0; $p['vx']=0.0; $p['vz']=0.0;
        self::event($world,[$id]);
        return ['token'=>$token,'expiresMs'=>$p['auth']['expiresMs'],'playerId'=>$id];
    }
    public static function authenticate(array $world, string $id, string $token, string $sessionHash, float $now): void {
        $auth=$world['players'][$id]['auth']??null;
        if (!$auth || !hash_equals($auth['sessionHash'],$sessionHash) || !hash_equals($auth['tokenHash'],hash('sha256',$token))) self::fail('unauthorized',403);
        if ($auth['expiresMs'] <= $now) self::fail('session-expired',401);
    }
    public static function walkable(float $x,float $z,array $l):bool {
        $r=$l['radius'];
        if($x<$l['min']+$r || $x>$l['max']-$r || $z<$l['min']+$r || $z>$l['max']-$r)return false;
        foreach($l['obstacles'] as $b)if($x>$b['minX']-$r && $x<$b['maxX']+$r && $z>$b['minZ']-$r && $z<$b['maxZ']+$r)return false;
        return true;
    }
    public static function integrate(array $p, float $x, float $z,?array $l=null,bool $sprint=false): array {
        $l??=self::layout(); $dt=self::TICK_MS/1000;
        $speed=$sprint ? $l['sprintSpeed'] : $l['speed'];
        $length=max(1.0,hypot($x,$z)); $tx=$x/$length*$speed; $tz=$z/$length*$speed;
        $dx=$tx-$p['vx']; $dz=$tz-$p['vz']; $change=hypot($dx,$dz); $scale=$change>0 ? min(1,$l['acceleration']*$dt/$change) : 0;
        $p['vx']+=$dx*$scale; $p['vz']+=$dz*$scale;
        // Substeps are shorter than the collider diameter, preventing tunnelling.
        for ($i=0;$i<2;$i++) {
            $nx=$p['x']+$p['vx']*$dt/2; $nz=$p['z']+$p['vz']*$dt/2;
            if (!self::walkable($nx,$nz,$l)) { $p['vx']=0.0; $p['vz']=0.0; break; }
            $p['x']=$nx; $p['z']=$nz;
        }
        return $p;
    }
    public static function inputs(array &$world, string $id, array $inputs, float $now): array {
        $candidate=$world;
        $result=self::applyInputs($candidate,$id,$inputs,$now);
        if ($result['changed']) $world=$candidate;
        return $result;
    }
    private static function applyInputs(array &$world, string $id, array $inputs, float $now): array {
        if (!array_is_list($inputs) || count($inputs)<1 || count($inputs)>4) self::fail('invalid-batch');
        $p=$world['players'][$id]; $changed=false; $ack=[];$others=[];$forest=ForestEncounter::active($world);
        $p['creditMs']=min(200.0,$p['creditMs']+max(0.0,$now-$p['clockMs'])); $p['clockMs']=$now;
        foreach ($inputs as $input) {
            if (!is_array($input) || array_is_list($input)) self::fail('invalid-intent');
            $seq=self::integer($input['seq']??null,1,2147483647);
            $kind=$input['kind']??null;
            if ($kind==='move') {
                self::keys($input,['seq','kind','x','z','sprint']);
                if (array_key_exists('sprint',$input) && !is_bool($input['sprint'])) self::fail('invalid-sprint');
                foreach (['x','z'] as $key) if (!isset($input[$key]) || (!is_int($input[$key]) && !is_float($input[$key])) || !is_finite((float)$input[$key]) || abs($input[$key])>1) self::fail('invalid-direction');
                $normalized=['seq'=>$seq,'kind'=>'move','x'=>(float)$input['x'],'z'=>(float)$input['z']];
                if ($input['sprint']??false) $normalized['sprint']=true;
            } elseif ($forest) {
                $normalized=ForestEncounter::validate($input,$seq);
            } elseif ($kind==='calibrate') {
                self::keys($input,['seq','kind','station']);
                if (!is_string($input['station']??null) || !isset(self::layout()['stations'][$input['station']])) self::fail('invalid-station');
                $normalized=['seq'=>$seq,'kind'=>'calibrate','station'=>$input['station']];
            } else self::fail('unsupported-intent');
            $digest=hash('sha256',json_encode($normalized,JSON_THROW_ON_ERROR));
            if ($seq<=$p['seq']) {
                if (!isset($p['receipts'][$seq]) || !hash_equals($p['receipts'][$seq],$digest)) self::fail('replay-conflict',409);
                $ack[]=$seq; continue;
            }
            if ($seq!==$p['seq']+1) self::fail('sequence-gap',409);
            if ($kind==='move') {
                if ($p['creditMs']+0.001<self::TICK_MS) self::fail('input-too-fast',429);
                $p['creditMs']-=self::TICK_MS;
                if(!$forest || $p['hp']>0)$p=self::integrate($p,(float)$input['x'],(float)$input['z'],$forest?ForestEncounter::layout():null,$normalized['sprint']??false);
            } elseif($forest){
                ForestEncounter::act($world,$p,$normalized,$now,$others);
            } else {
                $station=$input['station']; $target=self::layout()['stations'][$station];
                if (hypot($p['x']-$target['x'],$p['z']-$target['z'])>self::layout()['stationRadius']) self::fail('out-of-range',409);
                if ($world['objective']['complete'] || isset($world['objective']['stations'][$station]) || in_array($id,$world['objective']['stations'],true)) self::fail('already-contributed',409);
                $world['objective']['stations'][$station]=$id;
                if (count($world['objective']['stations'])===2) $world['objective']['complete']=true;
            }
            $p['seq']=$seq; $p['receipts'][$seq]=$digest; $p['receipts']=array_slice($p['receipts'],-32,null,true);
            $changed=true; $ack[]=$seq;
        }
        if ($changed) {
            $world['players'][$id]=$p; $ids=[$id,...$others,...CampaignRun::settle($world)];
            if (!$forest && $world['objective']['complete']) foreach ($world['objective']['stations'] as $participant) {
                if (!$world['players'][$participant]['rewardGranted']) {
                    $world['players'][$participant]['credits']+=10;
                    $world['players'][$participant]['rewardGranted']=true; $ids[]=$participant;
                }
            }
            self::event($world,$ids);
        }
        return ['acks'=>$ack,'changed'=>$changed];
    }
    public static function replication(array $world, ?int $after): array {
        if ($after!==null && $after>$world['version']) self::fail('future-version',409);
        $first=$world['events'][0]['version']??($world['version']+1);
        $base=['protocol'=>self::PROTOCOL,'worldId'=>$world['worldId'],'epoch'=>$world['epoch'],'version'=>$world['version']];
        if (isset($world['campaign'])) $base['campaign']=$world['campaign'];
        if ($after===null || $after<$first-1) {
            $players=[];foreach ($world['players'] as $id=>$p) $players[$id]=self::publicPlayer($p);
            return $base+['kind'=>'snapshot','state'=>['players'=>(object)$players,'objective'=>$world['objective']],'layout'=>ForestEncounter::active($world)?ForestEncounter::layout():self::layout()];
        }
        return $base+['kind'=>'delta','fromVersion'=>$after,'updates'=>array_values(array_filter($world['events'],static fn($e)=>$e['version']>$after))];
    }
}
