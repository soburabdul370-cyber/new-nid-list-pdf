<?php
declare(strict_types=1);

// MOMIN PDF SEARCH — Shared Storage & Configuration (PHP 8.2, Database-Free)
define('MOMIN_ROOT', dirname(__DIR__));
define('STORAGE_DIR', MOMIN_ROOT . '/storage');
define('PDF_DIR', STORAGE_DIR . '/pdfs');
define('CHUNK_DIR', STORAGE_DIR . '/chunks');
define('META_DIR', STORAGE_DIR . '/metadata');
define('INDEX_DIR', STORAGE_DIR . '/index');
define('CONFIG_DIR', STORAGE_DIR . '/config');
define('LOG_DIR', STORAGE_DIR . '/logs');
define('BACKUP_DIR', STORAGE_DIR . '/backups');
define('SESSION_DIR', STORAGE_DIR . '/sessions');

define('USERS_FILE', CONFIG_DIR . '/users.json');
define('SETTINGS_FILE', CONFIG_DIR . '/settings.json');
define('GEO_FILE', META_DIR . '/geo.json');
define('VARIANTS_FILE', META_DIR . '/geo_variants.json');
define('HISTORY_FILE', LOG_DIR . '/search_history.json');
define('INSTALL_LOCK', CONFIG_DIR . '/installed.lock');

function ensureStorageDirs(): void {
    foreach ([STORAGE_DIR, PDF_DIR, CHUNK_DIR, META_DIR, INDEX_DIR, CONFIG_DIR, LOG_DIR, BACKUP_DIR, SESSION_DIR] as $dir) {
        if (!is_dir($dir)) {
            mkdir($dir, 0750, true);
        }
    }
    $deny = STORAGE_DIR . '/.htaccess';
    if (!file_exists($deny)) {
        file_put_contents($deny, "Require all denied\nDeny from all\n");
    }
}

function sendJson(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function readJsonFile(string $path, mixed $fallback = []): mixed {
    if (!is_file($path)) return $fallback;
    $raw = file_get_contents($path);
    if ($raw === false) return $fallback;
    $decoded = json_decode($raw, true);
    return json_last_error() === JSON_ERROR_NONE ? $decoded : $fallback;
}

function writeJsonAtomic(string $path, mixed $data): bool {
    $dir = dirname($path);
    if (!is_dir($dir)) mkdir($dir, 0750, true);
    $tmp = $path . '.' . bin2hex(random_bytes(5)) . '.tmp';
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    if ($json === false || file_put_contents($tmp, $json, LOCK_EX) === false) {
        return false;
    }
    return rename($tmp, $path);
}

function sanitizeId(string $input): string {
    return substr((string)preg_replace('/[^a-zA-Z0-9_-]/', '', $input), 0, 64);
}

function safePathInside(string $baseDir, string $fileName): string {
    $base = realpath($baseDir);
    if ($base === false) {
        throw new RuntimeException('Storage directory unavailable');
    }
    $target = $base . DIRECTORY_SEPARATOR . basename($fileName);
    if (!str_starts_with($target, $base . DIRECTORY_SEPARATOR)) {
        throw new RuntimeException('Invalid path');
    }
    return $target;
}

function appendSystemLog(string $level, string $category, string $message): void {
    $entry = [
        'timestamp' => gmdate('c'),
        'level' => $level,
        'category' => $category,
        'message' => $message,
    ];
    $file = $level === 'error' ? LOG_DIR . '/errors.log' : LOG_DIR . '/processing.log';
    @file_put_contents($file, json_encode($entry, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
}
