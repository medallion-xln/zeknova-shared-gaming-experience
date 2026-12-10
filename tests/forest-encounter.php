<?php
declare(strict_types=1);
require __DIR__.'/../api/authority/WorldAuthority.php';
function check(bool $ok,string $why):void{if(!$ok)throw new RuntimeException($why);}
function world():array{
    $w=WorldAuthority::create('forest-test');WorldAuthority::join($w,'a','a','Solo','hash',0);return $w;
}
function input(array &$w,string $id,string $kind,int $now,array $args=[]):void{
    WorldAuthority::inputs($w,$id,[['kind'=>$kind,'seq'=>$w['players'][$id]['seq']+1]+$args],$now);
}
$w=world();input($w,'a','ready',0);$seen=[];$phases=[];$damage=false;
for($n=1;$n<1900 && !$w['objective']['complete'];$n++){
    ForestEncounter::advance($w,$n*50);$o=$w['objective'];$seen[$o['stage']]=true;$phases[$o['phase']]=true;
    if($o['stage']==='rest' || $n%8===0){
        $p=$w['players']['a'];$x=$o['bossX']-$p['x'];$z=$o['bossZ']-$p['z'];$len=hypot($x,$z);
        input($w,'a','fire',$n*50,['x'=>$x/$len,'z'=>$z/$len]);
    }
    if($w['players']['a']['hp']<100)$damage=true;
}
check($w['objective']['complete'] && count($phases)===3 && count($seen)>=4,'solo must reach a resolution through real inputs');
check($w['players']['a']['credits']===0,'practice must not grant credits');
$last=$w['players']['a']['seq'];$round=$w['objective']['round'];
input($w,'a','ready',110000);check($w['objective']['round']===$round+1 && $w['players']['a']['hp']===100,'rematch');
WorldAuthority::inputs($w,'a',[['kind'=>'ready','seq'=>$last+1]],110001);check($w['objective']['round']===$round+1,'replayed start');
$w=world();WorldAuthority::join($w,'b','b','Partner','hash',0);
$w['objective']['stage']='warning';$w['objective']['tick']=40;
$w['players']['b']['hp']=0;input($w,'a','rescue',1000);check($w['players']['b']['hp']===48,'nearby rescue');
$w['players']['a']['x']=4.75;$w['players']['a']['z']=-1.;
input($w,'a','dash',1100,['x'=>1,'z'=>0]);check($w['players']['a']['x']<4.86,'dash must stop at cover');
check($w['players']['a']['immuneUntil']===44,'four authoritative immunity ticks');
$w['players']['a']['z']=4.;$x=$w['players']['a']['x'];input($w,'a','dash',1101,['x'=>1,'z'=>0]);
check($w['players']['a']['x']===$x,'cooldown');
$w['objective']['stage']='flight';$w['objective']['at']=35;$w['objective']['tick']=40;
$first=ForestEncounter::points($w['objective'])[0];$w['players']['a']['x']=$first[0];$w['players']['a']['z']=$first[1];
$w['combatClock']=2000.;ForestEncounter::advance($w,2050.);check($w['players']['a']['hp']===100,'protected note contact');
$w['players']['a']['immuneUntil']=0;ForestEncounter::advance($w,2100.);check($w['players']['a']['hp']===88,'real projectile contact');
$pre=$w;try{input($w,'a','fire',2150,['x'=>0,'z'=>0,'hp'=>0]);throw new RuntimeException('accepted unexpected field');}catch(AuthorityFailure $e){check($w===$pre,'rejected input atomicity');}
$x=$w['objective']['tick'];ForestEncounter::advance($w,200000);check($w['objective']['tick']===$x,'freeze unattended clock');
$w=world();WorldAuthority::join($w,'b','b','Away','hash',0);
$w['players']['a']['hp']=0;$w['players']['a']['seenMs']=8000;
$w['objective']['stage']='flight';$w['combatClock']=7950;
ForestEncounter::advance($w,8000);
check($w['objective']['stage']==='fallen' && $w['players']['b']['hp']===100,'an absent player cannot hold a lost round open');
echo "PASS solo three phases, rehearsal restart and replay, rescue, collision, dash window, cooldown and unattended recovery\n";
