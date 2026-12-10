<?php
declare(strict_types=1);
require __DIR__ . '/editor-domain.php';

const WORLD_HEADER = "<?php exit; ?>\n";
const BIOMES = ['forest','desert','highlands','arctic','wetlands'];
$directory = getenv('ZEKNOVA_WORLD_DIR') ?: dirname($projectPath) . '/worlds';
function world_path($id): string {
    global $directory;
    if (!is_string($id) || !preg_match('/^zeknova-[a-z0-9]+(?:-[a-z0-9]+)*$/D',$id) || strlen($id)>80) zeknova_error('Invalid world ID.',422);
    return $directory . '/' . $id . '.world.php';
}
function world_digest(array $project): string {
    if(empty($project['prefabs'])) $project['prefabs']=(object)[];
    return hash('sha256',json_encode($project,JSON_THROW_ON_ERROR));
}
function world_load($id,bool $discovery=false): ?array {
    $path = world_path($id);
    if (!file_exists($path)) zeknova_error('World unavailable.',404);
    $s = file_get_contents($path);
    $w = str_starts_with($s,WORLD_HEADER) ? json_decode(substr($s,strlen(WORLD_HEADER)),true) : null;
    $valid=is_array($w)&&($w['id']??null)===$id&&($w['schemaVersion']??1)===1&&is_array($w['versions']??null)&&isset($w['versions'][$w['head']??0]);
    if ($valid) foreach($w['versions'] as $v) {
        if(!is_string($v['digest']??null)||!is_array($v['project']??null)||!hash_equals($v['digest'],world_digest($v['project']))) {$valid=false;break;}
    }
    if (!$valid) {
        if($discovery)return null;
        zeknova_error('World record failed its integrity check.',503);
    }
    return $w;
}
function world_info($w,$edit): array {
    $rev=$edit?$w['head']:$w['published'];
    return ['id'=>$w['id'],'name'=>$w['name'],'description'=>$w['description'],'revision'=>$rev,'published'=>$w['published'],
        'cover'=>isset($w['covers'][$rev])||isset($w['covers'][$w['published']]),'saved'=>$w['versions'][$rev]['saved'],'status'=>$rev===$w['published']?'Published':'Draft','biomes'=>BIOMES];
}
function world_project($w,$rev): array {
    $p=$w['versions'][$rev]['project']??null;
    if (!$p) zeknova_error('Revision unavailable.',404);
    if(empty($p['prefabs'])) $p['prefabs']=(object)[];
    return $p;
}
function validate_landscape($land,array $entities): void {
    $bad=static fn()=>zeknova_error('The landscape contains an invalid field.',422);
    if (!is_array($land)) $bad();
    foreach (['sky','water','mist','roadColor'] as $k) if (!is_string($land[$k]??null)||!preg_match('/^#[a-fA-F0-9]{6}$/D',$land[$k])) $bad();
    foreach (['ridges'=>[5,1,64],'river'=>[3,2,32],'lakes'=>[4,1,16],'road'=>[2,2,64],'arenas'=>[2,12,12],'regions'=>[2,5,5],'plots'=>[2,1,20]] as $key=>[$n,$min,$max]) {
        $rows=$land[$key]??null;
        if (!is_array($rows)||!array_is_list($rows)||count($rows)<$min||count($rows)>$max) $bad();
        foreach ($rows as $row) {
            if (!is_array($row)||!array_is_list($row)||count($row)!==$n) $bad();
            foreach($row as $v) if (!is_numeric($v)||!is_finite((float)$v)||abs($v)>130||is_string($v)) $bad();
            if (($key==='ridges'||$key==='lakes') && min($row[2],$row[3])<1) $bad();
            if ($key==='river'&&$row[2]<1) $bad();
        }
    }
    foreach (['settlement','landmark'] as $key) if (!in_array($land[$key]??'',array_column($entities,'id'),true)) $bad();
    for ($i=1;$i<count($land['river']);$i++) if ($land['river'][$i][0]<=$land['river'][$i-1][0]) $bad();
    $kit=explode(' ','AntennaPine Armillary BarkHouse Bunting ChoirCrown ChoirFlower ClimateVault CrownFern FloodSpillway Fossil GlassAcacia GlassRosette IceFans IceHouse KilnHouse MotherTree OrbitalWreck Orphanage RelayBloom RelayHouse RelayMast RimeCoral RootReliquary SignalLab SimAperture SimFragment SolarDial StiltPalm StoneGallery Stronghold SunGate TidalLily TideEngine TideGauge TrailMarker VentField WeirHouse');
    foreach ($entities as $e) {
        $type=$e['components']['zeknova']['type'];
        if(str_starts_with($type,'kit:')&&!in_array(substr($type,4),$kit,true)) $bad();
    }
    if(isset($land['trail'])){
        $trail=$land['trail'];
        if (!is_array($trail)||!is_string($trail['name']??null)||strlen($trail['name'])>100||!is_array($trail['steps']??null)||count($trail['steps'])<2||count($trail['steps'])>12) $bad();
        foreach($trail['steps'] as $step) if(!in_array($step['entity']??'',array_column($entities,'id'),true)||!is_string($step['hint']??null)||strlen($step['hint'])>300) $bad();
    }
    if(isset($land['encounters'])){
        $encounters=$land['encounters'];$ids=[];
        if(!is_array($encounters)||!array_is_list($encounters)||count($encounters)>24)$bad();
        foreach($encounters as $e){
            if(!is_array($e)||!is_string($e['id']??null)||!preg_match('/^[a-z0-9-]{1,48}$/D',$e['id'])||isset($ids[$e['id']]))$bad();
            $center=$e['center']??null;
            if(!is_array($center)||!array_is_list($center)||count($center)!==2)$bad();
            foreach($center as $coord)if((!is_int($coord)&&!is_float($coord))||!is_finite((float)$coord)||abs($coord)>83)$bad();
            $region=(int)floor(($center[0]+90)/36);
            if(($e['biome']??'')!==BIOMES[$region]||!in_array($e['role']??'',['stalker','spitter','skyray','burrower','saboteur','juggernaut'],true))$bad();
            $ids[$e['id']]=true;
        }
    }
    $expected=[1,4,2,0,1,4,3,0,4,0,2,3];
    foreach($land['arenas'] as $i=>[$x,$z]) if((int)floor(($x+90)/36)!==$expected[$i]||abs($x)>83||abs($z)>82) $bad();
    foreach($land['regions'] as $i=>[$x,$z]) if((int)floor(($x+90)/36)!==$i||abs($z)>87) $bad();
    if (!in_array($land['weather']??'', ['pollen','dust','embers','motes','aurora'],true)) $bad();
}
$id=$_GET['world']??null;
if ($method==='GET') {
    $token=editor_token($local);
    if ($id===null) {
        $canon=editor_read($projectPath);$r=$canon['metadata']['game']['revision'];
        $rows=[['id'=>'zeknova','name'=>'ZekNova','description'=>'Original team campaign','revision'=>$r,'published'=>$r,'saved'=>gmdate('c',filemtime($projectPath)),'status'=>'Published','biomes'=>BIOMES]];
        $unavailable=[];
        foreach(glob($directory.'/*.world.php')?:[] as $file) {
            $worldId=basename($file,'.world.php');$w=world_load($worldId,true);
            if (!$w){$unavailable[]=$worldId;continue;}
            if ($local||$w['published']) $rows[]=world_info($w,$local);
        }
        zeknova_response(['worlds'=>$rows,'unavailable'=>$local?$unavailable:[],'writable'=>$local,'token'=>$token,
            'persistentCoop'=>$local&&getenv('ZEKNOVA_AUTHORITY_ENABLED')==='1'&&getenv('ZEKNOVA_PERSISTENT_COOP')==='1']);
    }
    $w=world_load($id);$edit=isset($_GET['edit'])&&$local;
    $rev=isset($_GET['rev'])?(int)$_GET['rev']:($edit?$w['head']:$w['published']);
    if (!$edit&&!in_array($rev,$w['releases'],true)) zeknova_error('Revision has not been published.',404);
    if(isset($_GET['cover'])){
        $cover=$w['covers'][$rev]??null;if(!$cover)zeknova_error('Preview unavailable.',404);
        header('Content-Type: image/jpeg');echo base64_decode($cover);exit;
    }
    $history=[];
    foreach($w['versions'] as $i=>$v) if ($edit||in_array($i,$w['releases'],true)) $history[]=['revision'=>$i,'saved'=>$v['saved'],'published'=>in_array($i,$w['releases'],true),'digest'=>$v['digest']];
    zeknova_response(['project'=>world_project($w,$rev),'world'=>world_info($w,$edit),'history'=>$history,'token'=>$token,'writable'=>$local]);
}
if ($method!=='POST') zeknova_error('Method not allowed.',405);
$input=editor_input($local);$action=$input['action']??'save';$path=world_path($id);
if (!is_dir($directory)&&!mkdir($directory,0755,true)) zeknova_error('World directory unavailable.',503);
$lock=fopen($directory.'/.registry.lock','c+');
if (!$lock||!flock($lock,LOCK_EX)) zeknova_error('Could not acquire world lock.',503);
if ($action==='create'||$action==='duplicate') {
    if (file_exists($path)) zeknova_error('World ID already exists.',409);
    $name=trim((string)($input['name']??''));$desc=trim((string)($input['description']??''));
    if (!$name||strlen($name)>120||strlen($desc)>700) zeknova_error('Invalid name or description.',422);
    $w=['id'=>$id,'name'=>$name,'description'=>$desc,'head'=>0,'published'=>0,'versions'=>[],'releases'=>[]];
    $project=editor_read($projectPath);
    if ($action==='duplicate'&&($input['source']??'')!=='zeknova') { $source=world_load($input['source']??'');$project=world_project($source,$source['head']); }
    $project['metadata']['game']['worldId']=$id;$project['name']=$name;
} else {
    $w=world_load($id);
    if (($input['baseRevision']??null)!==$w['head']) zeknova_error('Revision changed. Reopen the world before saving.',409);
    if ($action==='save') $project=$input['project']??null;
    elseif ($action==='restore') $project=world_project($w,(int)($input['revision']??0));
    elseif ($action==='publish') {
        $project=world_project($w,$w['head']);
        validate_landscape($project['metadata']['game']['landscape']??null,$project['worlds']['main']['entities']);
        if(isset($input['cover'])){
            $jpeg=base64_decode($input['cover'],true);
            $size=$jpeg===false?false:@getimagesizefromstring($jpeg);
            if (!$size||$size[2]!==IMAGETYPE_JPEG||$size[0]>1024||$size[1]>1024||strlen($jpeg)>320000) zeknova_error('Invalid world preview.',422);
            $w['covers'][$w['head']]??=$input['cover'];
        }
        $w['published']=$w['head'];if (!in_array($w['head'],$w['releases'],true)) $w['releases'][]=$w['head'];
    } else zeknova_error('Unknown world command.',422);
}
if (!is_array($project)||($project['metadata']['game']['worldId']??'')!==$id) zeknova_error('World identity mismatch.',422);
editor_validate($project);
if(isset($project['metadata']['game']['landscape'])) validate_landscape($project['metadata']['game']['landscape'],$project['worlds']['main']['entities']);
if ($action!=='publish') {
    $rev=++$w['head'];$project['metadata']['game']['revision']=$rev;
    $project['components']=editor_read($projectPath)['components'];
    if(empty($project['prefabs'])) $project['prefabs']=(object)[];
    $w['versions'][$rev]=['saved'=>gmdate('c'),'digest'=>world_digest($project),'project'=>$project];
}
$w['schemaVersion']=1;
$content=WORLD_HEADER.json_encode($w,JSON_HEX_TAG|JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)."\n";
$tmp=$directory.'/.pending-'.bin2hex(random_bytes(8)).'.php';
if(file_put_contents($tmp,$content)!==strlen($content)||!rename($tmp,$path)){@unlink($tmp);zeknova_error('Could not commit world revision.',503);}
zeknova_response(['ok'=>true,'revision'=>$w['head'],'world'=>world_info($w,true),'project'=>$project]);
