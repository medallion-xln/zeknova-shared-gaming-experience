<?php
declare(strict_types=1);

/** Public team metadata only: never copy an officer's email or account ID. */
function zeknova_team_summary(array $user, array $snapshot, array $previous = []): array
{
    $score = $snapshot['civilizationScore'] ?? 0;
    $score = is_numeric($score) && is_finite((float)$score) ? max(0.0, min(1000000.0, (float)$score)) : 0.0;
    return [
        'schema' => 'zeknova.team-summary.v1',
        'teamName' => substr((string)($user['teamName'] ?? ''), 0, 80),
        'teamCode' => zeknova_team_key((string)($user['teamCode'] ?? '')),
        // One teammate's older personal campaign must not lower the team's run.
        'score' => max($score, (float)($previous['score'] ?? 0)),
        'phase' => max(1, min(4, max((int)($snapshot['phase'] ?? 1), (int)($previous['phase'] ?? 1)))),
    ];
}

/** Read current shared files and historical, pre-summary campaign archives. */
function zeknova_leaderboard_row(array $save): ?array
{
    $summary = is_array($save['summary'] ?? null) ? $save['summary'] : [];
    $name = (string)($summary['teamName'] ?? $save['user']['teamName'] ?? '');
    $code = (string)($summary['teamCode'] ?? $save['user']['teamCode'] ?? '');
    if ($name === '' || $code === '') return null;
    $score = $summary['score'] ?? $save['civilizationScore'] ?? 0;
    return [
        'teamName' => $name,
        'teamCode' => $code,
        'score' => is_numeric($score) && is_finite((float)$score) ? (float)$score : 0.0,
        'phase' => max(1, min(4, (int)($summary['phase'] ?? $save['phase'] ?? 1))),
        'updatedAt' => (string)($save['updatedAt'] ?? ''),
        'archived' => isset($save['archivedAt']),
    ];
}
