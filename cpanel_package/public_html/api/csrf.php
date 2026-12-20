<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

function getBearerToken(): ?string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (str_starts_with($header, 'Bearer ')) {
        return trim(substr($header, 7));
    }
    return null;
}

function hashSessionToken(string $token): string {
    return hash('sha256', $token);
}

function requireAuthenticatedAdmin(): array {
    $token = getBearerToken();
    if (!$token || strlen($token) < 16) {
        sendJson(['error' => 'Unauthorized. Please sign in.'], 401);
    }
    $hash = hashSessionToken($token);
    $sessionFile = safePathInside(SESSION_DIR, $hash . '.json');
    $session = readJsonFile($sessionFile, null);
    if (!$session || strtotime($session['expiresAt'] ?? '') < time()) {
        if (is_file($sessionFile)) @unlink($sessionFile);
        sendJson(['error' => 'Session expired. Please sign in again.'], 401);
    }
    $users = readJsonFile(USERS_FILE, []);
    foreach ($users as $user) {
        if (($user['id'] ?? '') === ($session['userId'] ?? '')) {
            return $user;
        }
    }
    sendJson(['error' => 'Account not found.'], 401);
}

function generateCsrfToken(): string {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start([
            'cookie_httponly' => true,
            'cookie_secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
            'cookie_samesite' => 'Strict',
        ]);
    }
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function verifyCsrfHeader(): bool {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    return $sent !== '' && $expected !== '' && hash_equals($expected, $sent);
}
