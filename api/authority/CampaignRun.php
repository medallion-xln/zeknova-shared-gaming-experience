<?php
declare(strict_types=1);

/** A local team run pinned to a single published world release. */
final class CampaignRun
{
    public static function enabled(): bool
    {
        return getenv('ZEKNOVA_PERSISTENT_COOP') === '1';
    }

    public static function scope(mixed $input): array
    {
        if (!is_array($input) || array_is_list($input)) WorldAuthority::fail('invalid-run');
        WorldAuthority::keys($input, ['world', 'revision', 'run']);
        $world = $input['world'] ?? null;
        $run = $input['run'] ?? null;
        if (!is_string($world) || !preg_match('/^zeknova(?:-[a-z0-9]+)*$/D', $world) || strlen($world) > 80
            || !is_string($run) || !preg_match('/^[a-z0-9][a-z0-9-]{0,31}$/D', $run)) {
            WorldAuthority::fail('invalid-run');
        }
        return ['world' => $world, 'revision' => WorldAuthority::integer($input['revision'] ?? null, 0, 2147483647), 'run' => $run];
    }

    public static function worldId(string $team, array $scope): string
    {
        return 'campaign-' . substr(hash('sha256', implode('|', [$team, $scope['world'], $scope['run']])), 0, 40);
    }

    public static function release(array $scope): array
    {
        $canonical = $scope['world'] === 'zeknova';
        $path = getenv('ZEKNOVA_PROJECT_PATH') ?: dirname(__DIR__, 2) . '/games/zeknova/project.json';
        if (!$canonical) {
            $directory = getenv('ZEKNOVA_WORLD_DIR') ?: dirname($path) . '/worlds';
            $path = $directory . '/' . $scope['world'] . '.world.php';
        }
        if (is_link($path) || !is_file($path)) WorldAuthority::fail('release-unavailable', 404);
        $raw = file_get_contents($path);
        if ($raw === false) WorldAuthority::fail('release-unavailable', 503);
        try {
            if ($canonical) {
                $project = json_decode($raw, true, 128, JSON_THROW_ON_ERROR);
                $digest = hash('sha256', $raw);
            } else {
                $header = "<?php exit; ?>\n";
                if (!str_starts_with($raw, $header)) WorldAuthority::fail('invalid-release', 503);
                $record = json_decode(substr($raw, strlen($header)), true, 128, JSON_THROW_ON_ERROR);
                $revision = $scope['revision'];
                if (($record['id'] ?? null) !== $scope['world'] || !in_array($revision, $record['releases'] ?? [], true)) {
                    WorldAuthority::fail('release-unavailable', 404);
                }
                $release = $record['versions'][$revision] ?? [];
                $project = $release['project'] ?? null;
                if (!is_array($project)) WorldAuthority::fail('invalid-release', 503);
                if (empty($project['prefabs'])) $project['prefabs'] = (object)[];
                $digest = hash('sha256', json_encode($project, JSON_THROW_ON_ERROR));
                if ($digest !== ($release['digest'] ?? null)) WorldAuthority::fail('invalid-release', 503);
            }
        } catch (JsonException) { WorldAuthority::fail('invalid-release', 503); }
        $metadata = $project['metadata']['game'] ?? [];
        if (($metadata['revision'] ?? null) !== $scope['revision'] || ($metadata['worldId'] ?? 'zeknova') !== $scope['world']) {
            WorldAuthority::fail('release-unavailable', 404);
        }
        return $scope + ['digest' => $digest, 'name' => (string)($project['name'] ?? $scope['world'])];
    }

    public static function requirePinned(array $checkpoint, array $requested): void
    {
        foreach (['world', 'revision', 'run', 'digest'] as $field) {
            if (array_key_exists($field, $requested) && ($checkpoint[$field] ?? null) !== $requested[$field]) {
                WorldAuthority::fail('run-release-mismatch', 409);
            }
        }
    }

    /** Settle the existing Forest combat result in the same checkpoint as the accepted shot. */
    public static function settle(array &$world): array
    {
        $objective = &$world['objective'];
        if (!isset($world['campaign']) || !$objective['complete'] || isset($objective['resolution'])) return [];
        $participants = [];
        foreach ($world['players'] as $id => &$officer) {
            if (($officer['hits'] ?? 0) < 1 || $officer['rewardGranted']) continue;
            $officer['credits'] += 100;
            $officer['timber'] = 25;
            $officer['iron'] = 15;
            $officer['rewardGranted'] = true;
            $participants[] = $id;
        }
        unset($officer);
        $objective['resolution'] = ['mission' => 'forest-expedition', 'guardian' => 'forest_serephina',
            'round' => $objective['round'], 'completedTick' => $objective['tick'], 'rewardedOfficers' => count($participants)];
        return $participants;
    }
}
