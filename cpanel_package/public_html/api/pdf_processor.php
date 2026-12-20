<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';

/**
 * Database-Free PHP 8.2 PDF Text Extraction & Index Builder
 * Supports:
 * 1. `pdftotext` CLI when available on shared host (fast for large 200MB-1GB PDFs)
 * 2. Pure-PHP FlateDecode stream & UTF-16BE ActualText fallback when shell execution is disabled
 */
function extractPdfTextLines(string $pdfPath): array {
    $lines = [];
    // Preferred on hosts that allow exec + poppler-utils pdftotext
    if (function_exists('shell_exec') && is_executable('/usr/bin/pdftotext')) {
        $cmd = '/usr/bin/pdftotext -layout -enc UTF-8 ' . escapeshellarg($pdfPath) . ' -';
        $output = (string)@shell_exec($cmd);
        if (trim($output) !== '') {
            $pages = explode("\f", $output);
            foreach ($pages as $i => $pageText) {
                foreach (preg_split('/\r?\n/', trim($pageText)) ?: [] as $line) {
                    $line = trim($line);
                    if ($line !== '') {
                        $lines[] = ['page' => $i + 1, 'text' => $line];
                    }
                }
            }
            return $lines;
        }
    }

    // Pure PHP fallback for compressed/uncompressed text streams
    $raw = (string)file_get_contents($pdfPath);
    if (preg_match_all('/stream\r?\n(.*?)\r?\nendstream/s', $raw, $matches)) {
        $page = 1;
        foreach ($matches[1] as $stream) {
            $decoded = @gzuncompress($stream);
            $body = $decoded !== false ? $decoded : $stream;
            if (preg_match_all('/\/ActualText\s*<([0-9A-Fa-f\s]+)>/u', $body, $am)) {
                foreach ($am[1] as $hex) {
                    $bin = hex2bin((string)preg_replace('/\s+/', '', $hex));
                    if ($bin !== false) {
                        $text = trim(mb_convert_encoding(substr($bin, 2), 'UTF-8', 'UTF-16BE'));
                        if ($text !== '') $lines[] = ['page' => $page, 'text' => $text];
                    }
                }
                $page++;
            }
        }
    }
    return $lines;
}

function buildIndexForPdf(string $pdfId): array {
    $id = sanitizeId($pdfId);
    $metaFile = safePathInside(META_DIR, $id . '.json');
    $pdfFile = safePathInside(PDF_DIR, $id . '.pdf');
    $meta = readJsonFile($metaFile, null);
    if (!$meta || !is_file($pdfFile)) {
        throw new RuntimeException('PDF or metadata not found.');
    }

    $lines = extractPdfTextLines($pdfFile);
    $records = [];
    foreach ($lines as $idx => $entry) {
        $records[] = [
            'id' => $id . '_p' . $entry['page'] . '_l' . ($idx + 1),
            'pdfId' => $id,
            'pdfFileName' => $meta['fileName'],
            'pageNumber' => $entry['page'],
            'refCode' => 'P' . $entry['page'] . '-L' . ($idx + 1),
            'primaryName' => mb_substr($entry['text'], 0, 80, 'UTF-8'),
            'rawText' => $entry['text'],
            'verificationStatus' => 'verified',
        ];
    }

    writeJsonAtomic(safePathInside(INDEX_DIR, 'index_' . $id . '.json'), [
        'pdfId' => $id,
        'updatedAt' => gmdate('c'),
        'records' => $records,
    ]);

    $meta['status'] = 'completed';
    $meta['progress'] = 100;
    $meta['recordCount'] = count($records);
    $meta['processedAt'] = gmdate('c');
    writeJsonAtomic($metaFile, $meta);

    return $meta;
}
