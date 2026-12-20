<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/csrf.php';

ensureStorageDirs();
requireAuthenticatedAdmin();

$action = $_POST['action'] ?? $_GET['action'] ?? '';

if ($action === 'chunk' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $uploadId = sanitizeId((string)($_POST['uploadId'] ?? ''));
    $chunkIndex = (int)($_POST['chunkIndex'] ?? -1);
    if ($uploadId === '' || $chunkIndex < 0 || !isset($_FILES['chunk'])) {
        sendJson(['error' => 'Missing uploadId, chunkIndex, or chunk file.'], 400);
    }
    $chunkDir = CHUNK_DIR . '/' . $uploadId;
    if (!is_dir($chunkDir)) mkdir($chunkDir, 0750, true);
    $dest = $chunkDir . '/part_' . str_pad((string)$chunkIndex, 6, '0', STR_PAD_LEFT);
    if (!move_uploaded_file($_FILES['chunk']['tmp_name'], $dest)) {
        sendJson(['error' => 'Failed to save uploaded chunk. Check disk quota and folder permissions.'], 500);
    }
    sendJson(['ok' => true, 'uploadId' => $uploadId, 'chunkIndex' => $chunkIndex]);
}

if ($action === 'complete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
    $uploadId = sanitizeId((string)($body['uploadId'] ?? ''));
    $totalChunks = (int)($body['totalChunks'] ?? 0);
    $fileName = basename((string)($body['fileName'] ?? 'document.pdf'));
    $visibility = ($body['visibility'] ?? 'restricted') === 'public' ? 'public' : 'restricted';

    if ($uploadId === '' || $totalChunks <= 0) {
        sendJson(['error' => 'Invalid upload completion payload.'], 400);
    }

    $chunkDir = CHUNK_DIR . '/' . $uploadId;
    $pdfId = 'pdf_' . bin2hex(random_bytes(5));
    $targetPath = safePathInside(PDF_DIR, $pdfId . '.pdf');

    $out = fopen($targetPath, 'wb');
    if (!$out) {
        sendJson(['error' => 'Unable to open destination PDF file for writing.'], 500);
    }

    for ($i = 0; $i < $totalChunks; $i++) {
        $part = $chunkDir . '/part_' . str_pad((string)$i, 6, '0', STR_PAD_LEFT);
        if (!is_file($part)) {
            fclose($out);
            @unlink($targetPath);
            sendJson(['error' => 'Missing chunk ' . $i], 400);
        }
        $in = fopen($part, 'rb');
        if ($in) {
            stream_copy_to_stream($in, $out);
            fclose($in);
        }
        @unlink($part);
    }
    fclose($out);
    @rmdir($chunkDir);

    // Validate PDF magic header
    $fh = fopen($targetPath, 'rb');
    $header = $fh ? fread($fh, 1024) : '';
    if ($fh) fclose($fh);
    if (!str_contains((string)$header, '%PDF-')) {
        @unlink($targetPath);
        sendJson(['error' => 'File validation failed: not a valid PDF document.'], 400);
    }

    $sizeBytes = filesize($targetPath) ?: 0;
    $meta = [
        'id' => $pdfId,
        'title' => pathinfo($fileName, PATHINFO_FILENAME),
        'fileName' => $fileName,
        'sizeBytes' => $sizeBytes,
        'visibility' => $visibility,
        'status' => 'queued',
        'progress' => 10,
        'uploadedAt' => gmdate('c'),
        'checksumSha256' => hash_file('sha256', $targetPath),
    ];
    writeJsonAtomic(safePathInside(META_DIR, $pdfId . '.json'), $meta);
    appendSystemLog('info', 'upload', 'Assembled PDF ' . $fileName . ' (' . $sizeBytes . ' bytes)');

    sendJson(['ok' => true, 'pdf' => $meta]);
}

sendJson(['error' => 'Unsupported upload action.'], 400);
