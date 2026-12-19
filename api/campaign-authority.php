<?php
declare(strict_types=1);

/**
 * Server-authoritative campaign verification helpers.
 *
 * Computes score, phase, rank, and project completion purely from persisted
 * building records (never from client-reported civilizationScore or phase).
 *
 * Modes (controlled via ZEKNOVA_CAMPAIGN_AUTHORITY):
 *   - 'verified-dual' (default): preserves prototype summary.score/phase while
 *     attaching server-computed summary.verified attestation.
 *   - 'strict': overrides summary.score/phase with the server-computed values.
 */

function zeknova_campaign_authority_mode(): string
{
    $mode = strtolower(trim((string)(getenv('ZEKNOVA_CAMPAIGN_AUTHORITY') ?: '')));
    return $mode === 'strict' ? 'strict' : 'verified-dual';
}

function zeknova_building_min_rank(string $type): string
{
    static $tiers = [
        'capitol' => 'lieutenant',
        'hospital' => 'lieutenant',
        'university' => 'lieutenant',
        'transit' => 'lieutenant',
        'commerce' => 'lieutenant',
        'planetary_capitol' => 'captain',
        'war_economy' => 'captain',
        'defense_contractor' => 'captain',
        'corporate_hq' => 'captain',
        'stock_exchange' => 'captain',
    ];
    return $tiers[$type] ?? 'ensign';
}

function zeknova_rank_allows_building(string $rank, string $type): bool
{
    static $order = ['ensign' => 1, 'lieutenant' => 2, 'captain' => 3];
    $have = $order[strtolower(trim($rank))] ?? 1;
    $need = $order[zeknova_building_min_rank($type)] ?? 1;
    return $have >= $need;
}

/**
 * @param array<int, mixed> $buildings
 * @param array<string, mixed> $bossDefeats
 * @return array{schema:string, mode:string, score:float, phase:int, rank:string, projects:int, buildings:int, biomesActive:int, bossDefeats:int, attestedAt:string}
 */
function zeknova_verify_campaign_state(array $buildings, array $bossDefeats = []): array
{
    $living = 0;
    $coverage = [];
    $activeBiomes = [];
    foreach ($buildings as $building) {
        if (!is_array($building)) continue;
        $health = $building['health'] ?? null;
        if ($health !== null && (float)$health <= 0) continue;
        $type = (string)($building['type'] ?? '');
        if ($type === '') continue;
        $living++;
        $biome = isset($building['biome']) && is_string($building['biome']) && $building['biome'] !== ''
            ? $building['biome']
            : (isset($building['x']) && is_numeric($building['x']) ? zeknova_biome_at((float)$building['x']) : null);
        if ($biome !== null) {
            $activeBiomes[$biome] = true;
            $coverage[$type][$biome] = true;
        }
    }

    $projects = 0;
    $need = count(ZEKNOVA_BIOME_BANDS);
    foreach (zeknova_project_types() as $type) {
        if (count($coverage[$type] ?? []) === $need) $projects++;
    }

    $biomesActive = count($activeBiomes);
    $bossCount = 0;
    foreach ($bossDefeats as $defeat) {
        if (is_array($defeat) && !empty($defeat['rewardId'])) {
            $bossCount++;
        }
    }

    $phase = $projects >= 12 ? 4 : ($projects >= 8 ? 3 : ($projects >= 4 ? 2 : 1));
    $rank = zeknova_rank_for_infrastructure($projects);
    $score = $projects * 100 + $living * 10 + $biomesActive * 25 + $bossCount * 75;

    return [
        'schema' => 'zeknova.campaign-authority.v1',
        'mode' => zeknova_campaign_authority_mode(),
        'score' => (float)$score,
        'phase' => $phase,
        'rank' => $rank,
        'projects' => $projects,
        'buildings' => $living,
        'biomesActive' => $biomesActive,
        'bossDefeats' => $bossCount,
        'attestedAt' => gmdate('c'),
    ];
}
