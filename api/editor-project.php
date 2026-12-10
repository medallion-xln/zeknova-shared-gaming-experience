<?php
declare(strict_types=1);
require __DIR__ . '/editor-domain.php';
if ($method === 'GET') zeknova_response(['project'=>editor_read($projectPath),'writable'=>$local,'token'=>editor_token($local)]);
if ($method !== 'POST') zeknova_error('Method not allowed.', 405);
$input = editor_input($local);
$project = $input['project'] ?? null;
if (!is_array($project)) zeknova_error('Project required.', 422);
if (isset($project['metadata']['game']['worldId'])) zeknova_error('Select the world in the World Library before saving.',422);
editor_validate($project);
$lock = fopen(ZEKNOVA_DATA_DIR . '/editor-project.lock', 'c+');
if (!$lock || !flock($lock, LOCK_EX)) zeknova_error('Unable to lock the project.', 503);
try {
    $current = editor_read($projectPath);
    $revision = (int)($current['metadata']['game']['revision'] ?? 0);
    if (($input['baseRevision'] ?? null) !== $revision) zeknova_error('The project changed in another editor. Reload it before saving.', 409);
    $project['metadata']['game']['revision'] = $revision + 1;
    if (empty($project['prefabs'])) $project['prefabs'] = (object)[];
    // Component reflection is fixed by the repository's bridge, never supplied as code.
    $project['components'] = editor_read(dirname(__DIR__) . '/games/zeknova/project.json')['components'];
    $json = json_encode($project, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR) . "\n";
    $tmp = $projectPath . '.tmp-' . bin2hex(random_bytes(6));
    if (file_put_contents($tmp, $json, LOCK_EX) === false || !rename($tmp, $projectPath)) { @unlink($tmp); zeknova_error('Unable to save the source project.', 503); }
    @chmod($projectPath, 0644);
    zeknova_response(['ok'=>true, 'project'=>$project, 'revision'=>$revision+1]);
} finally { flock($lock, LOCK_UN); fclose($lock); }
