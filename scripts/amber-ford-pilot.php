<?php
declare(strict_types=1);
// Only invoked by the loopback developer launcher in a fresh temporary directory.
if (PHP_SAPI!=='cli' || getenv('ZEKNOVA_ENV')!=='local' || !getenv('ZEKNOVA_DATA_DIR')) exit(1);
require __DIR__.'/../api/bootstrap.php';
require_once __DIR__.'/../api/forest/Store.php';
if (!str_starts_with(basename(ZEKNOVA_DATA_DIR),'zeknova-ford-') || count(scandir(ZEKNOVA_DATA_DIR))!==2) exit(1);
$team='AMBER-FORD';
$hash=hash('sha256',$team);
$path=zeknova_save_path($team);
$lock=campaign_lock($path,LOCK_EX);
$shared=['campaignId'=>'initial','version'=>1,'revision'=>0,'buildings'=>[],'worldProgress'=>[],
    'summary'=>['teamName'=>'Amber Ford pilot','teamCode'=>$team,'score'=>0,'phase'=>1],'updatedAt'=>gmdate('c')];
forest_write($path,$shared);
// Find the first eligible council without modifying the gameplay inputs.
$seed=hexdec(substr(hash('sha256',$hash.':initial'),0,7));
$s=ForestSimulation::create('initial',0,$seed,ForestSimulation::support([]));
$r=Civilizations::found($s,Civilizations::support([]));
$ford=AmberFord::create(0);
for ($tick=1;$tick<=288;$tick++) {
    ForestSimulation::advance($s,$tick*300,static function($s,$trade) use (&$r,&$ford) {
        Civilizations::step($r,$s,$trade);
        AmberFord::advance($ford,$s,$r['desert'],0,true);
    });
    if ($ford['active']) break;
}
if (!$ford['active']) throw new RuntimeException('No first-day dispute');
$now=time();
forest_update_locked($hash,$shared,$now-$tick*300);
$pilot=forest_update_locked($hash,$shared,$now);
if (!is_file(ZEKNOVA_DATA_DIR.'/forest-'.$hash.'.json')) throw new RuntimeException('Missing pilot checkpoint');
echo "Join team $team to play the isolated Amber Ford dispute.\n";
