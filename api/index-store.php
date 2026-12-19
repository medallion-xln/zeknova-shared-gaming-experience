<?php
declare(strict_types=1);

/**
 * Fail-safe SQLite WAL index store backing leaderboard and team-catalog lookups.
 *
 * The JSON files under ZEKNOVA_DATA_DIR remain the source of truth for saves,
 * archives, and enrollments. This index eliminates O(N) glob()+parse scans on
 * every leaderboard/team request. If PDO/pdo_sqlite is unavailable or opening
 * the database fails, all helpers return null/false so callers seamlessly fall
 * back to the existing JSON scan.
 */

function zeknova_index_path(): string
{
    return ZEKNOVA_DATA_DIR . '/zeknova-index.sqlite';
}

function zeknova_index_db(): ?PDO
{
    static $cache = [];
    $path = zeknova_index_path();
    if (array_key_exists($path, $cache)) {
        return $cache[$path];
    }
    if (!class_exists('PDO') || !in_array('sqlite', PDO::getAvailableDrivers(), true)) {
        $cache[$path] = null;
        return null;
    }
    try {
        $pdo = new PDO('sqlite:' . $path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA journal_mode = WAL;');
        $pdo->exec('PRAGMA synchronous = NORMAL;');
        $pdo->exec('PRAGMA busy_timeout = 5000;');
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS leaderboard_entries (
                entry_key TEXT PRIMARY KEY,
                team_code TEXT NOT NULL,
                team_name TEXT NOT NULL,
                score REAL NOT NULL,
                phase INTEGER NOT NULL,
                updated_at TEXT NOT NULL,
                archived INTEGER NOT NULL DEFAULT 0,
                verified_score REAL NOT NULL DEFAULT 0,
                verified_phase INTEGER NOT NULL DEFAULT 1,
                verified_rank TEXT NOT NULL DEFAULT \'ensign\',
                verified_projects INTEGER NOT NULL DEFAULT 0,
                authority_verified INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
                ON leaderboard_entries(score DESC, updated_at ASC, team_code ASC);
            CREATE TABLE IF NOT EXISTS team_enrollments (
                enroll_key TEXT PRIMARY KEY,
                team_code TEXT NOT NULL,
                team_name TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_enroll_team
                ON team_enrollments(team_code);
            CREATE TABLE IF NOT EXISTS index_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );'
        );
        // Safe idempotent column migration for existing SQLite indexes created before Wave 3.
        $cols = [];
        foreach ($pdo->query('PRAGMA table_info(leaderboard_entries)')->fetchAll() as $col) {
            $cols[(string)($col['name'] ?? '')] = true;
        }
        $migrations = [
            'verified_score' => 'REAL NOT NULL DEFAULT 0',
            'verified_phase' => 'INTEGER NOT NULL DEFAULT 1',
            'verified_rank' => "TEXT NOT NULL DEFAULT 'ensign'",
            'verified_projects' => 'INTEGER NOT NULL DEFAULT 0',
            'authority_verified' => 'INTEGER NOT NULL DEFAULT 0',
        ];
        foreach ($migrations as $name => $definition) {
            if (!isset($cols[$name])) {
                $pdo->exec("ALTER TABLE leaderboard_entries ADD COLUMN {$name} {$definition}");
            }
        }
        @chmod($path, 0640);
        $cache[$path] = $pdo;
        return $pdo;
    } catch (Throwable $error) {
        error_log('ZekNova index store unavailable: ' . $error->getMessage());
        $cache[$path] = null;
        return null;
    }
}

function zeknova_index_meta_get(PDO $pdo, string $key): ?string
{
    $stmt = $pdo->prepare('SELECT value FROM index_meta WHERE key = :key LIMIT 1');
    $stmt->execute([':key' => $key]);
    $value = $stmt->fetchColumn();
    return $value === false ? null : (string)$value;
}

function zeknova_index_meta_set(PDO $pdo, string $key, string $value): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO index_meta (key, value) VALUES (:key, :value)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    $stmt->execute([':key' => $key, ':value' => $value]);
}

function zeknova_index_upsert_leaderboard(string $entryKey, ?array $row): bool
{
    if ($entryKey === '' || $row === null) {
        return false;
    }
    $pdo = zeknova_index_db();
    if ($pdo === null) {
        return false;
    }
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO leaderboard_entries (entry_key, team_code, team_name, score, phase, updated_at, archived, verified_score, verified_phase, verified_rank, verified_projects, authority_verified)
             VALUES (:entry_key, :team_code, :team_name, :score, :phase, :updated_at, :archived, :verified_score, :verified_phase, :verified_rank, :verified_projects, :authority_verified)
             ON CONFLICT(entry_key) DO UPDATE SET
               team_code = excluded.team_code,
               team_name = excluded.team_name,
               score = excluded.score,
               phase = excluded.phase,
               updated_at = excluded.updated_at,
               archived = excluded.archived,
               verified_score = excluded.verified_score,
               verified_phase = excluded.verified_phase,
               verified_rank = excluded.verified_rank,
               verified_projects = excluded.verified_projects,
               authority_verified = excluded.authority_verified'
        );
        $stmt->execute([
            ':entry_key' => $entryKey,
            ':team_code' => (string)($row['teamCode'] ?? ''),
            ':team_name' => (string)($row['teamName'] ?? ''),
            ':score' => (float)($row['score'] ?? 0.0),
            ':phase' => max(1, min(4, (int)($row['phase'] ?? 1))),
            ':updated_at' => (string)($row['updatedAt'] ?? ''),
            ':archived' => !empty($row['archived']) ? 1 : 0,
            ':verified_score' => (float)($row['verifiedScore'] ?? 0.0),
            ':verified_phase' => max(1, min(4, (int)($row['verifiedPhase'] ?? 1))),
            ':verified_rank' => (string)($row['verifiedRank'] ?? 'ensign'),
            ':verified_projects' => max(0, (int)($row['verifiedProjects'] ?? 0)),
            ':authority_verified' => !empty($row['authorityVerified']) ? 1 : 0,
        ]);
        return true;
    } catch (Throwable $error) {
        error_log('ZekNova leaderboard index upsert failed: ' . $error->getMessage());
        return false;
    }
}

function zeknova_index_hydrate_leaderboard(PDO $pdo): void
{
    if (!function_exists('zeknova_leaderboard_row')) {
        require_once __DIR__ . '/team-summary.php';
    }
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO leaderboard_entries (entry_key, team_code, team_name, score, phase, updated_at, archived, verified_score, verified_phase, verified_rank, verified_projects, authority_verified)
             VALUES (:entry_key, :team_code, :team_name, :score, :phase, :updated_at, :archived, :verified_score, :verified_phase, :verified_rank, :verified_projects, :authority_verified)
             ON CONFLICT(entry_key) DO NOTHING'
        );
        foreach (glob(ZEKNOVA_DATA_DIR . '/team-*.json') ?: [] as $path) {
            $json = @file_get_contents($path);
            $save = $json !== false ? json_decode($json, true) : null;
            if (!is_array($save)) continue;
            $row = zeknova_leaderboard_row($save);
            if ($row === null) continue;
            $stmt->execute([
                ':entry_key' => basename($path),
                ':team_code' => (string)$row['teamCode'],
                ':team_name' => (string)$row['teamName'],
                ':score' => (float)$row['score'],
                ':phase' => max(1, min(4, (int)$row['phase'])),
                ':updated_at' => (string)$row['updatedAt'],
                ':archived' => !empty($row['archived']) ? 1 : 0,
                ':verified_score' => (float)($row['verifiedScore'] ?? 0.0),
                ':verified_phase' => max(1, min(4, (int)($row['verifiedPhase'] ?? 1))),
                ':verified_rank' => (string)($row['verifiedRank'] ?? 'ensign'),
                ':verified_projects' => max(0, (int)($row['verifiedProjects'] ?? 0)),
                ':authority_verified' => !empty($row['authorityVerified']) ? 1 : 0,
            ]);
        }
        zeknova_index_meta_set($pdo, 'leaderboard_hydrated', gmdate('c'));
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

/** @return array<int, array{teamName:string, teamCode:string, score:float, phase:int, updatedAt:string, archived:bool}>|null */
function zeknova_index_leaderboard(int $limit = 100): ?array
{
    $pdo = zeknova_index_db();
    if ($pdo === null) {
        return null;
    }
    try {
        if (zeknova_index_meta_get($pdo, 'leaderboard_hydrated') === null) {
            zeknova_index_hydrate_leaderboard($pdo);
        }
        $safeLimit = max(1, min(500, $limit));
        $stmt = $pdo->prepare(
            'SELECT team_name AS teamName, team_code AS teamCode, score, phase, updated_at AS updatedAt, archived,
                    verified_score AS verifiedScore, verified_phase AS verifiedPhase, verified_rank AS verifiedRank,
                    verified_projects AS verifiedProjects, authority_verified AS authorityVerified
             FROM leaderboard_entries
             ORDER BY score DESC, updated_at ASC, team_code ASC
             LIMIT :lim'
        );
        $stmt->bindValue(':lim', $safeLimit, PDO::PARAM_INT);
        $stmt->execute();
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            $rows[] = [
                'teamName' => (string)$row['teamName'],
                'teamCode' => (string)$row['teamCode'],
                'score' => (float)$row['score'],
                'phase' => (int)$row['phase'],
                'updatedAt' => (string)$row['updatedAt'],
                'archived' => ((int)$row['archived']) === 1,
                'verifiedScore' => (float)($row['verifiedScore'] ?? 0.0),
                'verifiedPhase' => (int)($row['verifiedPhase'] ?? 1),
                'verifiedRank' => (string)($row['verifiedRank'] ?? 'ensign'),
                'verifiedProjects' => (int)($row['verifiedProjects'] ?? 0),
                'authorityVerified' => ((int)($row['authorityVerified'] ?? 0)) === 1,
            ];
        }
        return $rows;
    } catch (Throwable $error) {
        error_log('ZekNova leaderboard index query failed: ' . $error->getMessage());
        return null;
    }
}

function zeknova_index_upsert_enrollment(string $enrollKey, string $teamCode, string $teamName, string $updatedAt): bool
{
    $code = strtoupper(trim($teamCode));
    $name = trim($teamName);
    if ($enrollKey === '' || $code === '' || $name === '') {
        return false;
    }
    $pdo = zeknova_index_db();
    if ($pdo === null) {
        return false;
    }
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO team_enrollments (enroll_key, team_code, team_name, updated_at)
             VALUES (:enroll_key, :team_code, :team_name, :updated_at)
             ON CONFLICT(enroll_key) DO UPDATE SET
               team_code = excluded.team_code,
               team_name = excluded.team_name,
               updated_at = excluded.updated_at'
        );
        $stmt->execute([
            ':enroll_key' => $enrollKey,
            ':team_code' => $code,
            ':team_name' => $name,
            ':updated_at' => $updatedAt,
        ]);
        return true;
    } catch (Throwable $error) {
        error_log('ZekNova enrollment index upsert failed: ' . $error->getMessage());
        return false;
    }
}

function zeknova_index_hydrate_enrollments(PDO $pdo): void
{
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO team_enrollments (enroll_key, team_code, team_name, updated_at)
             VALUES (:enroll_key, :team_code, :team_name, :updated_at)
             ON CONFLICT(enroll_key) DO NOTHING'
        );
        foreach (glob(ZEKNOVA_DATA_DIR . '/enroll-*.json') ?: [] as $path) {
            $decoded = json_decode((string)@file_get_contents($path), true);
            if (!is_array($decoded)) continue;
            $code = strtoupper(trim((string)($decoded['teamCode'] ?? '')));
            $name = trim((string)($decoded['teamName'] ?? ''));
            if ($code === '' || $name === '') continue;
            $stmt->execute([
                ':enroll_key' => basename($path),
                ':team_code' => $code,
                ':team_name' => $name,
                ':updated_at' => (string)($decoded['updatedAt'] ?? ''),
            ]);
        }
        zeknova_index_meta_set($pdo, 'enrollments_hydrated', gmdate('c'));
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

/** @return array<int, array{teamCode:string, teamName:string, members:int}>|null */
function zeknova_index_team_catalog(): ?array
{
    $pdo = zeknova_index_db();
    if ($pdo === null) {
        return null;
    }
    try {
        if (zeknova_index_meta_get($pdo, 'enrollments_hydrated') === null) {
            zeknova_index_hydrate_enrollments($pdo);
        }
        $rows = [];
        $stmt = $pdo->query(
            'SELECT team_code AS teamCode, MIN(team_name) AS teamName, COUNT(*) AS members
             FROM team_enrollments
             GROUP BY team_code
             ORDER BY teamName COLLATE NOCASE ASC'
        );
        foreach ($stmt->fetchAll() as $row) {
            $rows[] = [
                'teamCode' => (string)$row['teamCode'],
                'teamName' => (string)$row['teamName'],
                'members' => (int)$row['members'],
            ];
        }
        return $rows;
    } catch (Throwable $error) {
        error_log('ZekNova enrollment index query failed: ' . $error->getMessage());
        return null;
    }
}
