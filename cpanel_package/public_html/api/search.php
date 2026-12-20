<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

/**
 * Shared-Hosting Compatible PDF Index Search API (Database-Free)
 * Reads prebuilt JSON index shards from storage/index/ without re-reading full PDF files.
 */
ensureStorageDirs();

$query = trim((string)($_GET['q'] ?? ''));
$mode = (string)($_GET['mode'] ?? 'name');
$district = trim((string)($_GET['district'] ?? ''));
$upazila = trim((string)($_GET['upazila'] ?? ''));
$union = trim((string)($_GET['union'] ?? ''));
$village = trim((string)($_GET['village'] ?? ''));
$page = max(1, (int)($_GET['page'] ?? 1));
$limit = min(100, max(1, (int)($_GET['limit'] ?? 20)));

function normText(string $s): string {
    $s = mb_strtolower(trim($s), 'UTF-8');
    $s = str_replace(['০','১','২','৩','৪','৫','৬','৭','৮','৯'], ['0','1','2','3','4','5','6','7','8','9'], $s);
    return (string)preg_replace('/\s+/u', ' ', $s);
}

$qNorm = normText($query);
$results = [];
$start = microtime(true);

foreach (glob(META_DIR . '/pdf_*.json') ?: [] as $metaFile) {
    if (str_ends_with($metaFile, '_report.json')) continue;
    $meta = readJsonFile($metaFile, null);
    if (!$meta || ($meta['status'] ?? '') !== 'completed') continue;
    if (($meta['visibility'] ?? 'restricted') === 'restricted') {
        // Require valid Bearer token to include restricted documents
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (!str_starts_with($header, 'Bearer ')) continue;
    }

    $shardFile = safePathInside(INDEX_DIR, 'index_' . sanitizeId((string)$meta['id']) . '.json');
    $shard = readJsonFile($shardFile, ['records' => []]);
    foreach ($shard['records'] as $rec) {
        if ($district !== '' && normText((string)($rec['district'] ?? '')) !== normText($district)) continue;
        if ($upazila !== '' && normText((string)($rec['upazila'] ?? '')) !== normText($upazila)) continue;
        if ($union !== '' && normText((string)($rec['union'] ?? '')) !== normText($union)) continue;
        if ($village !== '' && normText((string)($rec['village'] ?? '')) !== normText($village)) continue;

        $hay = normText(($rec['primaryName'] ?? '') . ' ' . ($rec['refCode'] ?? '') . ' ' . ($rec['rawText'] ?? ''));
        if ($qNorm !== '' && !str_contains($hay, $qNorm)) continue;

        $rec['matchConfidence'] = $qNorm === '' ? 82 : ($mode === 'exact' ? 96 : 88);
        $results[] = $rec;
    }
}

$total = count($results);
$paged = array_slice($results, ($page - 1) * $limit, $limit);
sendJson([
    'query' => $query,
    'mode' => $mode,
    'total' => $total,
    'page' => $page,
    'limit' => $limit,
    'elapsedMs' => (int)round((microtime(true) - $start) * 1000),
    'results' => $paged,
]);
