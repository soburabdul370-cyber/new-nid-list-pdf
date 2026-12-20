# MOMIN PDF SEARCH — Database-Free AI PDF Search Platform

## Deployment on HostNeko cPanel (PHP 8.2, 5 GB Storage, No Database Required)

1. Extract the contents of `public_html/` into your cPanel `public_html/` directory.
2. Confirm PHP version is **8.2 or higher** inside cPanel **MultiPHP Manager**.
3. Open `https://your-domain.com/install.php` in your browser.
4. The **One-Click Installation Wizard** verifies:
   - PHP version (`>= 8.2`)
   - Required extensions (`json`, `mbstring`, `zlib`, `fileinfo`, `openssl`)
   - `upload_max_filesize` & `memory_limit`
   - Free disk space & writable `storage/` directory permissions
5. Enter your Admin email (`admin@gmail.com`) and choose a strong password. It is stored securely hashed via `password_hash()`. No hardcoded password exists in source code.
6. After installation succeeds, delete `install.php` for extra security.

## Shared Hosting Limits (Honest Technical Disclosure)
- **Chunked Upload (200 MB – 1 GB):** Supported via 2 MB chunk assembly (`api/upload_chunk.php`) so single-request PHP upload limits do not block uploads.
- **Disk Space:** On a 5 GB HostNeko plan, keep PDFs + JSON indexes + backups below ~4 GB total to avoid hitting host quota.
- **Very Large PDF Extraction / OCR:** Pure PHP text extraction handles small/medium text-based PDFs cleanly. For 500 MB–1 GB PDFs or image-scanned PDFs requiring OCR, shared hosting CPU/RAM execution timeouts may apply; use server `pdftotext` CLI when available or pre-extract text on a desktop/worker before uploading.

## Storage Structure (Zero MySQL / Zero PostgreSQL)
- `storage/pdfs/` — Uploaded PDF binaries (blocked from direct public access via `.htaccess`)
- `storage/chunks/` — Temporary upload chunks (deleted after assembly)
- `storage/metadata/` — PDF metadata, processing reports, geo tree, spelling variants
- `storage/index/` — Fast pre-built inverted JSON search shards
- `storage/config/` — Hashed admin accounts (`users.json`), settings, `installed.lock`
- `storage/logs/` — Processing logs, error logs, anonymized search history
- `storage/backups/` — One-click JSON metadata & index snapshots
- `storage/sessions/` — Hashed server-side session tokens

## Privacy & Responsible Use
- Restricted/private documents containing personal data require authenticated admin permission and are never exposed to public search.
- AI verification responses are strictly grounded in extracted PDF snippets and never fabricate names, IDs, locations, or page numbers.
