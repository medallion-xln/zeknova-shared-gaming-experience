<?php
declare(strict_types=1);

function zeknova_building_types(): array
{
    return ['power', 'water', 'communications', 'habitat', 'research', 'culture', 'governance', 'defense', 'bridge', 'boat',
        'capitol', 'hospital', 'university', 'transit', 'commerce', 'planetary_capitol', 'war_economy', 'defense_contractor', 'corporate_hq', 'stock_exchange',
        'zek_clinic', 'zek_watershed', 'zek_beacon', 'zek_grove', 'zek_habitat', 'zek_archive', 'zek_market', 'zek_watch', 'zek_transit'];
}

/** Shared input boundary for snapshots and heartbeats; legacy missing positions default to origin. */
function zeknova_world_record(array $record, int $nowMs): ?array
{
    $id = $record['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[a-zA-Z0-9_.:-]{1,80}$/', $id) || !in_array($record['type'] ?? null, zeknova_building_types(), true)) return null;
    foreach (['x'=>0, 'y'=>0, 'z'=>0, 'rotation'=>0, 'health'=>1000, 'level'=>1, 'healthUpdatedAt'=>0] as $key=>$default) {
        $value = $record[$key] ?? $default;
        if (!is_numeric($value) || !is_finite((float)$value)) return null;
        $record[$key] = (float)$value;
    }
    if (abs($record['x']) > 120 || abs($record['z']) > 120 || $record['y'] < -10 || $record['y'] > 80) return null;
    $record['rotation'] = fmod($record['rotation'], 2 * M_PI);
    $record['health'] = max(0, min(1000, (int)$record['health']));
    $record['maxHealth'] = 1000;
    $record['healthSchemaVersion'] = 1;
    $record['healthUpdatedAt'] = max(0, min($nowMs, (int)$record['healthUpdatedAt']));
    $record['level'] = max(1, min(10, (int)$record['level']));
    // Rank coverage derives from coordinates, rather than a claimed region.
    $record['biome'] = zeknova_biome_at($record['x']);
    return $record;
}
