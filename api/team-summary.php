<?php
declare(strict_types=1);
require_once __DIR__ . '/campaign-authority.php';

/** Public team metadata only: never copy an officer's email or account ID. */
function zeknova_team_summary(array $user, array $snapshot, array $previous = [], ?array $verified = null): array
{
    $score = $snapshot['civilizationScore'] ?? 0;
    $score = is_numeric($score) && is_finite((float)$score) ? max(0.0, min(1000000.0, (float)$score)) : 0.0;
    $phase = max(1, min(4, max((int)($snapshot['phase'] ?? 1), (int)($previous['phase'] ?? 1))));
    $summaryScore = max($score, (float)($previous['score'] ?? 0));
    if ($verified !== null && ($verified['mode'] ?? '') === 'strict') {
        // Strict mode ignores client-reported civilizationScore and phase entirely.
        $summaryScore = (float)($verified['score'] ?? 0.0);
        $phase = max(1, min(4, (int)($verified['phase'] ?? 1)));
    }
    $summary = [
        'schema' => 'zeknova.team-summary.v1',
        'teamName' => substr((string)($user['teamName'] ?? ''), 0, 80),
        'teamCode' => zeknova_team_key((string)($user['teamCode'] ?? '')),
        // One teammate's older personal campaign must not lower the team's run.
        'score' => $summaryScore,
        'phase' => $phase,
    ];
    if ($verified !== null) {
        $summary['verified'] = $verified;
    }
    return $summary;
}

/** Read current shared files and historical, pre-summary campaign archives. */
function zeknova_leaderboard_row(array $save): ?array
{
    $summary = is_array($save['summary'] ?? null) ? $save['summary'] : [];
    $name = (string)($summary['teamName'] ?? $save['user']['teamName'] ?? '');
    $code = (string)($summary['teamCode'] ?? $save['user']['teamCode'] ?? '');
    if ($name === '' || $code === '') return null;
    $score = $summary['score'] ?? $save['civilizationScore'] ?? 0;
    $verified = is_array($summary['verified'] ?? null) ? $summary['verified'] : null;
    if ($verified === null && is_array($save['buildings'] ?? null) && function_exists('zeknova_verify_campaign_state')) {
        $bossDefeats = is_array($save['missionStats']['bossDefeats'] ?? null) ? $save['missionStats']['bossDefeats'] : [];
        $verified = zeknova_verify_campaign_state($save['buildings'], $bossDefeats);
    }
    return [
        'teamName' => $name,
        'teamCode' => $code,
        'score' => is_numeric($score) && is_finite((float)$score) ? (float)$score : 0.0,
        'phase' => max(1, min(4, (int)($summary['phase'] ?? $save['phase'] ?? 1))),
        'updatedAt' => (string)($save['updatedAt'] ?? ''),
        'archived' => isset($save['archivedAt']),
        'verifiedScore' => $verified !== null ? (float)($verified['score'] ?? 0.0) : 0.0,
        'verifiedPhase' => $verified !== null ? max(1, min(4, (int)($verified['phase'] ?? 1))) : 1,
        'verifiedRank' => $verified !== null ? (string)($verified['rank'] ?? 'ensign') : 'ensign',
        'verifiedProjects' => $verified !== null ? (int)($verified['projects'] ?? 0) : 0,
        'authorityVerified' => $verified !== null,
    ];
}
