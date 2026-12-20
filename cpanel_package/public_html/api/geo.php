<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
ensureStorageDirs();
sendJson(readJsonFile(GEO_FILE, [
    'districts' => [],
    'totals' => ['districts' => 0, 'upazilas' => 0, 'unions' => 0, 'villages' => 0],
]));
