<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
ensureStorageDirs();

// One-Click Installation Wizard for HostNeko cPanel Shared Hosting (PHP 8.2, Database-Free)
$locked = is_file(INSTALL_LOCK);
$phpOk = version_compare(PHP_VERSION, '8.2.0', '>=');
$extensions = [
    'json' => extension_loaded('json'),
    'mbstring' => extension_loaded('mbstring'),
    'zlib' => extension_loaded('zlib'),
    'fileinfo' => extension_loaded('fileinfo'),
    'openssl' => extension_loaded('openssl'),
];
$allExtOk = !in_array(false, $extensions, true);
$freeBytes = @disk_free_space(MOMIN_ROOT) ?: 0;
$uploadMax = ini_get('upload_max_filesize');
$memoryLimit = ini_get('memory_limit');
$storageWritable = is_writable(STORAGE_DIR);

$message = '';
$error = '';

if (!$locked && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $siteName = trim((string)($_POST['site_name'] ?? 'MOMIN PDF SEARCH'));
    $adminEmail = strtolower(trim((string)($_POST['admin_email'] ?? 'admin@gmail.com')));
    $adminPassword = (string)($_POST['admin_password'] ?? '');
    $confirmPassword = (string)($_POST['confirm_password'] ?? '');

    if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
        $error = 'Please enter a valid admin email address.';
    } elseif (strlen($adminPassword) < 8) {
        $error = 'Password must be at least 8 characters long.';
    } elseif ($adminPassword !== $confirmPassword) {
        $error = 'Passwords do not match.';
    } elseif (!$phpOk || !$allExtOk || !$storageWritable) {
        $error = 'Please resolve the server requirement warnings before completing setup.';
    } else {
        $admin = [
            'id' => 'usr_' . bin2hex(random_bytes(5)),
            'email' => $adminEmail,
            'name' => 'Administrator',
            'role' => 'super_admin',
            'passwordHash' => password_hash($adminPassword, PASSWORD_DEFAULT),
            'mustChangePassword' => false,
            'canViewRestricted' => true,
            'createdAt' => gmdate('c'),
        ];
        writeJsonAtomic(USERS_FILE, [$admin]);
        writeJsonAtomic(SETTINGS_FILE, [
            'siteName' => $siteName,
            'siteSubtitle' => 'AI Powered PDF Information System',
            'maxUploadSizeMb' => 1024,
            'chunkSizeMb' => 2,
            'allowPublicSearch' => true,
            'requireLoginForDownloads' => true,
            'defaultLanguage' => 'bn',
            'updatedAt' => gmdate('c'),
        ]);
        file_put_contents(INSTALL_LOCK, gmdate('c'));
        $locked = true;
        $message = 'Installation complete! You can now sign in to MOMIN PDF SEARCH and delete install.php for extra security.';
    }
}
?>
<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MOMIN PDF SEARCH — One-Click Installation Wizard</title>
  <style>
    body { font-family: system-ui, sans-serif; background: linear-gradient(135deg,#eef4ff,#e9e5ff); color:#0f172a; margin:0; padding:32px 16px; }
    .card { max-width:680px; margin:0 auto; background:#fff; border-radius:20px; padding:28px; box-shadow:0 16px 40px -16px rgba(37,99,235,.22); border:1px solid #cbd5e1; }
    h1 { margin:0 0 6px; font-size:24px; color:#1e3a8a; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:18px 0; }
    .check { padding:10px 12px; border-radius:10px; background:#f8fafc; border:1px solid #e2e8f0; font-size:13px; display:flex; justify-content:space-between; }
    .ok { color:#15803d; font-weight:700; }
    .warn { color:#b45309; font-weight:700; }
    label { display:block; font-size:13px; font-weight:600; margin:12px 0 4px; }
    input { width:100%; box-sizing:border-box; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; font-size:14px; }
    button { margin-top:18px; width:100%; padding:12px; border:0; border-radius:12px; background:linear-gradient(90deg,#7c3aed,#2563eb); color:#fff; font-weight:700; font-size:15px; cursor:pointer; }
    .note { margin-top:16px; padding:12px; border-radius:10px; background:#eff6ff; border:1px solid #bfdbfe; font-size:12px; color:#1e40af; }
    .alert { padding:12px; border-radius:10px; margin:12px 0; font-size:13px; }
    .alert-ok { background:#dcfce7; color:#166534; }
    .alert-err { background:#fee2e2; color:#991b1b; }
  </style>
</head>
<body>
  <div class="card">
    <h1>MOMIN PDF SEARCH — Installation Wizard</h1>
    <p style="margin:0;color:#475569;font-size:14px;">Database-Free PHP 8.2 cPanel Setup (HostNeko Shared Hosting Compatible)</p>

    <div class="grid">
      <div class="check"><span>PHP Version (<?= htmlspecialchars(PHP_VERSION) ?>)</span><span class="<?= $phpOk ? 'ok' : 'warn' ?>"><?= $phpOk ? 'OK' : 'Need 8.2+' ?></span></div>
      <div class="check"><span>Required Extensions</span><span class="<?= $allExtOk ? 'ok' : 'warn' ?>"><?= $allExtOk ? 'OK' : 'Missing' ?></span></div>
      <div class="check"><span>Upload Limit (Single Chunk)</span><span class="ok"><?= htmlspecialchars((string)$uploadMax) ?></span></div>
      <div class="check"><span>Memory Limit</span><span class="ok"><?= htmlspecialchars((string)$memoryLimit) ?></span></div>
      <div class="check"><span>Free Disk Space</span><span class="ok"><?= round($freeBytes / (1024*1024)) ?> MB</span></div>
      <div class="check"><span>Storage Writable</span><span class="<?= $storageWritable ? 'ok' : 'warn' ?>"><?= $storageWritable ? 'Writable' : 'Chmod 750' ?></span></div>
    </div>

    <?php if ($message): ?><div class="alert alert-ok"><?= htmlspecialchars($message) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="alert alert-err"><?= htmlspecialchars($error) ?></div><?php endif; ?>

    <?php if ($locked): ?>
      <p style="font-size:14px;color:#15803d;font-weight:600;">Installer is locked because MOMIN PDF SEARCH is already installed.</p>
      <a href="/" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;">Open Application</a>
    <?php else: ?>
      <form method="post">
        <label>Site Name</label>
        <input name="site_name" value="MOMIN PDF SEARCH" required />
        <label>Admin Email</label>
        <input type="email" name="admin_email" value="admin@gmail.com" required />
        <label>Admin Password (min 8 chars, stored securely hashed)</label>
        <input type="password" name="admin_password" minlength="8" required />
        <label>Confirm Password</label>
        <input type="password" name="confirm_password" minlength="8" required />
        <button type="submit">Complete One-Click Installation</button>
      </form>
    <?php endif; ?>

    <div class="note">
      <strong>Shared Hosting Transparency Notice (HostNeko 5 GB):</strong><br/>
      Chunked upload allows large PDFs (200 MB – 1 GB) to bypass PHP's single-request <code>upload_max_filesize</code> limit. However, full-text extraction and OCR of 500 MB–1 GB scanned PDFs may exceed shared hosting CPU/RAM execution limits (<code>max_execution_time</code>). For very large scanned PDFs, pre-extract text or run background CLI indexing (<code>pdftotext</code>) when available on the host.
    </div>
  </div>
</body>
</html>
