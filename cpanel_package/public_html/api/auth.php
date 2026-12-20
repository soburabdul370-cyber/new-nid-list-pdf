<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/csrf.php';

ensureStorageDirs();

$action = $_GET['action'] ?? 'status';
$input = json_decode((string)file_get_contents('php://input'), true) ?: [];

if ($action === 'status') {
    $users = readJsonFile(USERS_FILE, []);
    sendJson([
        'needsSetup' => count($users) === 0,
        'installed' => is_file(INSTALL_LOCK),
    ]);
}

if ($action === 'login' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $email = strtolower(trim((string)($input['email'] ?? '')));
    $password = (string)($input['password'] ?? '');
    if ($email === '' || $password === '') {
        sendJson(['error' => 'Email and password are required.'], 400);
    }

    // Simple file-based rate limiting by IP
    $rateFile = safePathInside(LOG_DIR, 'rate_' . md5($_SERVER['REMOTE_ADDR'] ?? 'unknown') . '.json');
    $attempts = readJsonFile($rateFile, ['count' => 0, 'windowStart' => time()]);
    if (time() - (int)$attempts['windowStart'] > 900) {
        $attempts = ['count' => 0, 'windowStart' => time()];
    }
    if ((int)$attempts['count'] >= 8) {
        sendJson(['error' => 'Too many login attempts. Please wait 15 minutes.'], 429);
    }

    $users = readJsonFile(USERS_FILE, []);
    foreach ($users as &$u) {
        if (strtolower((string)$u['email']) === $email && password_verify($password, (string)$u['passwordHash'])) {
            @unlink($rateFile);
            $u['lastLoginAt'] = gmdate('c');
            writeJsonAtomic(USERS_FILE, $users);

            $token = bin2hex(random_bytes(32));
            $session = [
                'tokenHash' => hashSessionToken($token),
                'userId' => $u['id'],
                'createdAt' => gmdate('c'),
                'expiresAt' => gmdate('c', time() + 86400),
            ];
            writeJsonAtomic(safePathInside(SESSION_DIR, $session['tokenHash'] . '.json'), $session);
            unset($u['passwordHash']);
            sendJson(['token' => $token, 'user' => $u]);
        }
    }

    $attempts['count'] = (int)$attempts['count'] + 1;
    writeJsonAtomic($rateFile, $attempts);
    sendJson(['error' => 'Invalid email or password.'], 401);
}

if ($action === 'change-password' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $user = requireAuthenticatedAdmin();
    $current = (string)($input['currentPassword'] ?? '');
    $newPw = (string)($input['newPassword'] ?? '');
    if (strlen($newPw) < 8) {
        sendJson(['error' => 'New password must be at least 8 characters.'], 400);
    }
    $users = readJsonFile(USERS_FILE, []);
    foreach ($users as &$u) {
        if ($u['id'] === $user['id']) {
            if (!password_verify($current, (string)$u['passwordHash'])) {
                sendJson(['error' => 'Current password is incorrect.'], 403);
            }
            $u['passwordHash'] = password_hash($newPw, PASSWORD_DEFAULT);
            $u['mustChangePassword'] = false;
            writeJsonAtomic(USERS_FILE, $users);
            sendJson(['ok' => true]);
        }
    }
    sendJson(['error' => 'User not found.'], 404);
}

if ($action === 'logout' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $token = getBearerToken();
    if ($token) {
        $file = safePathInside(SESSION_DIR, hashSessionToken($token) . '.json');
        if (is_file($file)) @unlink($file);
    }
    sendJson(['ok' => true]);
}

sendJson(['error' => 'Invalid auth action.'], 400);
