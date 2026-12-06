<?php
declare(strict_types=1);
// Evaluate before the normal bootstrap: the disabled path opens no session or data file.
if (getenv('ZEKNOVA_ENV')!=='local' || getenv('ZEKNOVA_AUTHORITY_ENABLED')!=='1'
    || !in_array($_SERVER['REMOTE_ADDR']??'', ['127.0.0.1','::1'],true)) {
    http_response_code(404); header('Content-Type: application/json'); echo '{"error":"authority-disabled"}'; exit;
}
require __DIR__.'/bootstrap.php';
require __DIR__.'/authority/WorldAuthority.php';
$user=zeknova_require_user();
$lock=null;
$started=hrtime(true);
try {
    if (($_SERVER['REQUEST_METHOD']??'')!=='POST') WorldAuthority::fail('method-not-allowed',405);
    if (($_SERVER['HTTP_X_ZGE_AUTHORITY']??'')!=='1' || !str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json')) WorldAuthority::fail('json-header-required',415);
    $origin=$_SERVER['HTTP_ORIGIN']??null;
    if ($origin!==null && $origin!==((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off'?'https':'http').'://'.($_SERVER['HTTP_HOST']??''))) WorldAuthority::fail('origin-denied',403);
    if ((int)($_SERVER['CONTENT_LENGTH']??0)>8192) WorldAuthority::fail('payload-too-large',413);
    $raw=file_get_contents('php://input',false,null,0,8193);
    if ($raw===false || strlen($raw)>8192) WorldAuthority::fail('payload-too-large',413);
    $object=json_decode($raw,false,32,JSON_THROW_ON_ERROR);
    if (!is_object($object)) WorldAuthority::fail('object-required');
    $input=json_decode($raw,true,32,JSON_THROW_ON_ERROR);
    WorldAuthority::keys($input,['protocol','action','worldId','epoch','token','afterVersion','inputs','campaign']);
    if (($input['protocol']??null)!==WorldAuthority::PROTOCOL) WorldAuthority::fail('protocol-mismatch');
    $prefix=is_string($input['worldId']??null) && str_starts_with($input['worldId'],'forest-')?'forest-':'calibration-';
    $team=zeknova_team_key((string)$user['teamCode']);
    $scope=null;
    if (array_key_exists('campaign',$input)) {
        if (!CampaignRun::enabled()) WorldAuthority::fail('persistent-coop-disabled',404);
        $scope=CampaignRun::scope($input['campaign']);
    }
    $worldId=$scope===null?$prefix.substr(hash('sha256',$team),0,24):CampaignRun::worldId($team,$scope);
    if (($input['worldId']??null)!==$worldId) WorldAuthority::fail('cross-world-access',403);
    $action=$input['action']??null;
    if (!in_array($action,['join','sync','input'],true)) WorldAuthority::fail('unsupported-action');
    if ($action==='join') $allowed=['protocol','action','worldId'];
    else $allowed=$action==='sync'?['protocol','action','worldId','epoch','token','afterVersion']:['protocol','action','worldId','epoch','token','afterVersion','inputs'];
    if ($scope!==null) $allowed[]='campaign';
    WorldAuthority::keys($input,$allowed);
    $after=isset($input['afterVersion'])?WorldAuthority::integer($input['afterVersion'],0,2147483647):null;
    $directory=getenv('ZEKNOVA_AUTHORITY_DIR')?:'';
    $repo=realpath(dirname(__DIR__)); $real=realpath($directory);
    if (!$real || !str_starts_with($real,$repo.'/.local/zge21/') || is_link($directory) || (fileperms($real)&0077)!==0) WorldAuthority::fail('isolated-private-directory-required',503);
    umask(0077);
    $binding=hash('sha256',(string)$user['id'].'|'.$worldId);
    if ($scope===null && $action==='join' && !isset($_SESSION['zge21_principals'][$binding])) $_SESSION['zge21_principals'][$binding]=bin2hex(random_bytes(16));
    $id=$scope===null?($_SESSION['zge21_principals'][$binding]??''):substr($binding,0,32);
    $sessionHash=hash('sha256',session_id());
    session_write_close();
    $release=$scope!==null&&$action==='join'?CampaignRun::release($scope):null;
    $path=$real.'/'.$worldId.'.json'; $lockPath=$path.'.lock';
    if (is_link($path) || is_link($lockPath)) WorldAuthority::fail('invalid-store',503);
    $lock=fopen($lockPath,'c+');
    if (!$lock) WorldAuthority::fail('store-unavailable',503);
    $lockStarted=hrtime(true);
    $deadline=microtime(true)+0.2;
    while (!flock($lock,LOCK_EX|LOCK_NB)) { if (microtime(true)>=$deadline) WorldAuthority::fail('world-busy',503); usleep(2000); }
    $lockWaitMs=(hrtime(true)-$lockStarted)/1e6;
    if (is_file($path)) {
        try { $world=json_decode((string)file_get_contents($path),true,64,JSON_THROW_ON_ERROR); }
        catch (JsonException $e) { WorldAuthority::fail('invalid-checkpoint',503); }
        if (!is_array($world) || ($world['schema']??null)!==1 || ($world['worldId']??null)!==$worldId || !is_array($world['players']??null) || !is_array($world['events']??null) || !is_array($world['objective']??null) || !is_string($world['epoch']??null) || !is_int($world['version']??null)) WorldAuthority::fail('invalid-checkpoint',503);
        if ($scope!==null) CampaignRun::requirePinned($world['campaign']??[],$release??$scope);
    } elseif ($action==='join') $world=WorldAuthority::create($worldId,$release);
    else WorldAuthority::fail('world-missing',409);
    $updateStarted=hrtime(true);
    $now=microtime(true)*1000; $grant=null; $changed=false; $ack=[];
    if ($action==='join') { if(ForestEncounter::active($world))ForestEncounter::advance($world,$now);$grant=WorldAuthority::join($world,$id,(string)$user['id'],(string)$user['displayName'],$sessionHash,$now); $changed=true; }
    else {
        if (!is_string($input['token']??null) || strlen($input['token'])!==64) WorldAuthority::fail('unauthorized',403);
        WorldAuthority::authenticate($world,$id,$input['token'],$sessionHash,$now);
        if (($input['epoch']??null)!==$world['epoch']) WorldAuthority::fail('epoch-mismatch',409);
        // Validate cursor BEFORE any mutation; failed batches never reach disk.
        WorldAuthority::replication($world,$after);
        if(ForestEncounter::active($world)){
            $world['players'][$id]['seenMs']=$now;
            $changed=ForestEncounter::advance($world,$now);
        }
        if ($action==='input') {
            if (!is_array($input['inputs']??null)) WorldAuthority::fail('invalid-batch');
            $out=WorldAuthority::inputs($world,$id,$input['inputs'],$now); $changed=$changed || $out['changed']; $ack=$out['acks'];
        }
    }
    $response=WorldAuthority::replication($world,$after)+['playerId'=>$id,'selfSeq'=>$world['players'][$id]['seq'],'acks'=>$ack];
    if ($grant) $response['grant']=$grant;
    $updateMs=(hrtime(true)-$updateStarted)/1e6;
    $checkpointStarted=hrtime(true);
    // Encode both before commit. Readers share the stable lock; rename is the commit point.
    $encoded=json_encode($world,JSON_THROW_ON_ERROR|JSON_UNESCAPED_SLASHES);
    json_encode($response,JSON_THROW_ON_ERROR);
    if ($changed) {
        $pending=$path.'.pending';
        if (is_link($pending)) WorldAuthority::fail('invalid-store',503);
        $file=fopen($pending,'wb');
        if (!$file) WorldAuthority::fail('checkpoint-unavailable',503);
        try { if (fwrite($file,$encoded)!==strlen($encoded) || !fflush($file) || (function_exists('fsync') && !fsync($file))) WorldAuthority::fail('checkpoint-unavailable',503); }
        finally { fclose($file); }
        if (!rename($pending,$path)) WorldAuthority::fail('checkpoint-unavailable',503);
    }
    $response['metrics']=['processingMs'=>(hrtime(true)-$started)/1e6,'lockWaitMs'=>$lockWaitMs,'updateMs'=>$updateMs,'checkpointMs'=>(hrtime(true)-$checkpointStarted)/1e6,'checkpointBytes'=>$changed?strlen($encoded):0];
    flock($lock,LOCK_UN);fclose($lock);$lock=null;
    zeknova_response($response);
} catch (AuthorityFailure $e) { $status=$e->status;$reason=$e->reason; }
catch (JsonException $e) { $status=400;$reason='invalid-json-or-checkpoint'; }
catch (Throwable $e) { $status=503;$reason='authority-unavailable'; }
if (is_resource($lock)) { flock($lock,LOCK_UN);fclose($lock); }
zeknova_response(['error'=>$reason],$status);
