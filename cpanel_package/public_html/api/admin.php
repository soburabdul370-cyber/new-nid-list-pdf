<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/csrf.php';

ensureStorageDirs();
$admin = requireAuthenticatedAdmin();
$action = $_GET['action'] ?? 'pdfs';

if ($action === 'pdfs') {
    $items = [];
    foreach (glob(META_DIR . '/pdf_*.json') ?: [] as $f) {
        if (str_ends_with($f, '_report.json')) continue;
        $m = readJsonFile($f, null);
        if ($m) $items[] = $m;
    }
    sendJson(['pdfs' => $items]);
}

if ($action === 'delete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode((string)file_get_contents('php://input'), true) ?: [];
    $id = sanitizeId((string)($body['id'] ?? ''));
    if ($id === '') sendJson(['error' => 'Missing PDF id.'], 400);
    foreach ([safePathInside(PDF_DIR, $id . '.pdf'), safePathInside(META_DIR, $id . '.json'), safePathInside(INDEX_DIR, 'index_' . $id . '.json')] as $path) {
        if (is_file($path)) @unlink($path);
    }
    appendSystemLog('info', 'admin', 'Deleted PDF ' . $id . ' by ' . ($admin['email'] ?? 'admin'));
    sendJson(['ok' => true]);
}

if ($action === 'settings') {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $patch = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $current = readJsonFile(SETTINGS_FILE, []);
        $updated = array_merge($current, $patch, ['updatedAt' => gmdate('c')]);
        writeJsonAtomic(SETTINGS_FILE, $updated);
        sendJson(['settings' => $updated]);
    }
    sendJson(['settings' => readJsonFile(SETTINGS_FILE, [])]);
}

sendJson(['error' => 'Unknown admin action.'], 400);
