<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
ensureStorageDirs();

$pdfs = [];
$totalRecords = 0;
foreach (glob(META_DIR . '/pdf_*.json') ?: [] as $f) {
    if (str_ends_with($f, '_report.json')) continue;
    $m = readJsonFile($f, null);
    if ($m) {
        $pdfs[] = $m;
        $totalRecords += (int)($m['recordCount'] ?? 0);
    }
}
$geo = readJsonFile(GEO_FILE, ['totals' => ['districts' => 0, 'upazilas' => 0, 'unions' => 0, 'villages' => 0]]);
sendJson([
    'status' => 'ok',
    'phpVersion' => PHP_VERSION,
    'databaseFree' => true,
    'totalPdfs' => count($pdfs),
    'totalRecords' => $totalRecords,
    'geoTotals' => $geo['totals'],
    'freeDiskBytes' => @disk_free_space(MOMIN_ROOT) ?: 0,
]);
