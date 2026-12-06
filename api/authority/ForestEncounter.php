<?php
declare(strict_types=1);

/** Isolated server-owned Forest rehearsal. Time, damage and progression are never taken from clients. */
final class ForestEncounter {
    public static function score(): array {
        static $score;
        return $score ??= json_decode(file_get_contents(__DIR__.'/../../src/game/encounters/forest-score.json'),true,32,JSON_THROW_ON_ERROR);
    }
    public static function active(array $world): bool { return ($world['objective']['id']??'')==='forest-canticle'; }
    public static function initial(string $world): array {
        return ['id'=>'forest-canticle','seed'=>hexdec(substr(hash('sha256',$world),0,6)),'tick'=>0,'stage'=>'waiting',
            'at'=>0,'phrase'=>0,'phase'=>1,'hp'=>self::score()['bossHealth'],'pattern'=>0,'angle'=>0,'lastSinger'=>null,
            'complete'=>false,'duets'=>0,'round'=>1,'bossX'=>0.,'bossZ'=>-3.];
    }
    public static function layout(): array {
        return ['id'=>'forest-choir-v1','min'=>-10.,'max'=>10.,'y'=>0.,'radius'=>.45,'speed'=>5.4,'sprintSpeed'=>8.37,'acceleration'=>33.,
            'tickMs'=>50,'obstacles'=>[['minX'=>-6.3,'maxX'=>-5.3,'minZ'=>-2.,'maxZ'=>0.],['minX'=>5.3,'maxX'=>6.3,'minZ'=>-2.,'maxZ'=>0.]],'stations'=>[]];
    }
    public static function officer(int $index): array {
        return ['x'=>($index%3-1)*1.25,'z'=>5.5,'vx'=>0.,'vz'=>0.,'hp'=>100,'fireAt'=>0,'dashAt'=>0,'immuneUntil'=>0,'hits'=>0,'rescues'=>0,'lastShot'=>-100,'lastDash'=>-100,'shotX'=>0.,'shotZ'=>-1.,'shotHit'=>false];
    }
    public static function points(array $o): array {
        if ($o['stage']!=='flight') return [];
        $s=self::score();$a=$o['angle'];$t=($o['tick']-$o['at'])/$s['flight'];$p=$s['patterns'][$o['pattern']];$out=[];
        if ($p['family']==='lanes') {
            for ($i=0;$i<$p['count'];$i++) {
                $side=$i-10; if(abs($side)<2) continue;
                $v=-11+$t*$p['reach'];
                $out[]=[$side*cos($a)-$v*sin($a),$side*sin($a)+$v*cos($a)];
            }
        } else {
            foreach ($p['family']==='echo'?[0,.32]:[0] as $lag) {
                if ($t<$lag) continue;
                for($i=2;$i<$p['count']-1;$i++) {
                    $u=$i*2*M_PI/$p['count'];$r=.8+($t-$lag)*($p['reach']+$p['wobble']*cos($p['lobes']*$u));
                    $out[]=[$o['bossX']+$r*cos($a+$u),$o['bossZ']+$r*sin($a+$u)];
                }
            }
        }
        return $out;
    }
    private static function setStage(array &$o,string $stage): void {
        $o['stage']=$stage;$o['at']=$o['tick'];
        if($stage==='rest')$o['lastSinger']=null;
    }
    private static function warn(array &$o): void {
        $score=self::score();$seq=$score['sequences'][$o['phase']-1];$o['pattern']=$seq[$o['phrase']%count($seq)];
        $o['angle']=(($o['seed']%11+$o['phrase']*3)%18)*M_PI/9;
        $o['bossX']=2.4*sin($o['phrase']*1.7);$o['bossZ']=-3+.8*cos($o['phrase']*1.7);
        self::setStage($o,'warning');
    }
    public static function advance(array &$world,float $now): bool {
        $o=&$world['objective'];$s=self::score();
        if (in_array($o['stage'],['waiting','complete','fallen'],true)) return false;
        $steps=(int)floor(max(0,$now-($world['combatClock']??$now))/$s['tickMs']);
        if(!$steps)return false;
        // Discard unattended time; don't deliver a backlog of attacks on reconnect.
        if($steps>8){$world['combatClock']=$now;return true;}
        $world['combatClock']+=$steps*$s['tickMs'];$changed=[];
        // A dropped officer keeps their durable position and suit. After the grace
        // period they neither take damage nor prevent the present crew from retrying.
        $present=static fn($p)=>$now-max($p['clockMs']??0,$p['seenMs']??0)<=6000;
        if(!array_filter($world['players'],$present))return true;
        for($k=0;$k<$steps;$k++){
            $o['tick']++;$age=$o['tick']-$o['at'];$stage=$o['stage'];
            if($stage==='intro' && $age>=$s['intro']) self::warn($o);
            elseif($stage==='warning' && $age>=$s['warning']) self::setStage($o,'flight');
            elseif($stage==='flight' && $age>=$s['flight']) self::setStage($o,'rest');
            elseif($stage==='rest' && $age>=$s['rest']){$o['phrase']++;self::warn($o);}
            $points=self::points($o);
            foreach($world['players'] as $id=>&$p){
                if(!$present($p) || $p['hp']<=0 || $p['immuneUntil']>$o['tick'])continue;
                foreach($points as [$x,$z]){
                    if(hypot($p['x']-$x,$p['z']-$z)>.45+$s['radius'])continue;
                    $p['hp']=max(0,$p['hp']-12);
                    if ($p['hp'] === 0) $p['vx'] = $p['vz'] = 0.;
                    $p['immuneUntil']=$o['tick']+12;$changed[$id]=true;break;
                }
            }
            unset($p);
            if(!array_filter($world['players'],fn($p)=>$present($p)&&$p['hp']>0)){self::setStage($o,'fallen');break;}
        }
        WorldAuthority::event($world,array_keys($changed));return true;
    }
    public static function validate(array $input,int $seq): array {
        $kind=$input['kind'];$out=['seq'=>$seq,'kind'=>$kind];
        if(in_array($kind,['fire','dash'],true)){
            WorldAuthority::keys($input,['seq','kind','x','z']);
            foreach(['x','z'] as $k){
                $v=$input[$k]??null;if((!is_float($v)&&!is_int($v))||!is_finite((float)$v)||abs($v)>1)WorldAuthority::fail('invalid-direction');
                $out[$k]=(float)$v;
            }
        }else{
            if(!in_array($kind,['ready','rescue'],true))WorldAuthority::fail('unsupported-intent');
            WorldAuthority::keys($input,['seq','kind']);
        }
        return $out;
    }
    public static function act(array &$world,array &$p,array $input,float $now,array &$changed): void {
        $o=&$world['objective'];$s=self::score();$tick=$o['tick'];$kind=$input['kind'];
        if($kind==='ready'){
            if($o['stage']==='complete' && isset($world['campaign']))return;
            if($o['stage']==='waiting'){self::setStage($o,'intro');$world['combatClock']=$now;}
            elseif(in_array($o['stage'],['fallen','complete'],true)){
                $round=$o['round']+1;$o=self::initial($world['worldId']);$o['round']=$round;
                foreach($world['players'] as $id=>&$q){$q=array_replace($q,self::officer(count($changed)));$changed[]=$id;}unset($q);
                $p=$world['players'][$p['id']];self::setStage($o,'intro');$world['combatClock']=$now;
            }
            return;
        }
        if($p['hp']<=0 || !in_array($o['stage'],['warning','flight','rest'],true))return;
        if($kind==='rescue'){
            foreach($world['players'] as $id=>&$q){
                if($q['hp']===0 && hypot($q['x']-$p['x'],$q['z']-$p['z'])<=2.2){
                    $q['hp']=48;$q['vx']=$q['vz']=0.;$q['immuneUntil']=$tick+30;$changed[]=$id;$p['rescues']++;break;
                }
            }unset($q);return;
        }
        $mag=hypot($input['x'],$input['z']);if($mag<.01)return;
        $dx=$input['x']/$mag;$dz=$input['z']/$mag;
        if($kind==='dash'){
            if($tick<$p['dashAt'])return;
            $p['dashAt']=$tick+$s['dashCooldown'];$p['lastDash']=$tick;$p['immuneUntil']=max($p['immuneUntil'],$tick+$s['dashImmunity']);
            for($i=0;$i<$s['dashSteps'];$i++){
                $x=$p['x']+$dx*$s['dashDistance']/$s['dashSteps'];$z=$p['z']+$dz*$s['dashDistance']/$s['dashSteps'];
                if(!WorldAuthority::walkable($x,$z,self::layout()))break;
                $p['x']=$x;$p['z']=$z;
            }
            $p['vx']=0.;$p['vz']=0.;return;
        }
        if($tick<$p['fireAt'])return;
        $p['fireAt']=$tick+$s['fireCooldown'];$p['lastShot']=$tick;$p['shotX']=$dx;$p['shotZ']=$dz;$p['shotHit']=false;
        $x=$o['bossX']-$p['x'];$z=$o['bossZ']-$p['z'];$distance=hypot($x,$z);
        if($distance>14. || ($x*$dx+$z*$dz)<max(0.,$distance*.975))return;
        for($i=1;$i<ceil($distance/.4);$i++){
            $frac=$i/ceil($distance/.4);if(!WorldAuthority::walkable($p['x']+$x*$frac,$p['z']+$z*$frac,self::layout()))return;
        }
        $p['shotHit']=true;$damage=$o['stage']==='rest'?9:3;
        if($o['stage']==='rest' && $o['lastSinger']!==null && $o['lastSinger']!==$p['id']){$damage+=3;$o['duets']++;}
        if($o['stage']==='rest')$o['lastSinger']=$p['id'];
        $p['hits']++;$o['hp']=max(0,$o['hp']-$damage);
        if($o['hp']===0){$o['complete']=true;self::setStage($o,'complete');return;}
        $phase=$o['hp']<=60?3:($o['hp']<=120?2:1);
        if($phase!==$o['phase']){$o['phase']=$phase;$o['phrase']=0;$o['lastSinger']=null;self::setStage($o,'intro');}
    }
}
