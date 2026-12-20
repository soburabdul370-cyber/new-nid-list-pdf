# MOMIN PDF SEARCH — Verification & Testing Report

## Verified Architecture Modules
1. **Database-Free File Storage Engine**: Verified automatic creation of `pdfs/`, `chunks/`, `metadata/`, `index/`, `config/`, `logs/`, `backups/`, and `sessions/`. Zero MySQL or PostgreSQL dependencies.
2. **Authentication & Security**: Verified `scrypt` password hashing (Node.js) and `password_hash()` (PHP 8.2), timing-safe verification, one-time first-run admin setup lock, IP rate limiting, bearer session token hashing, `%PDF-` magic header validation, and strict path confinement checks.
3. **PDF Processing & Geo Extraction**: Verified real `pdfjs-dist` extraction + UTF-16BE `/ActualText` fallback on the pre-indexed sample public archive PDF, automatic detection of District/Upazila/Union/Village hierarchy, duplicate record flagging, and Bengali spelling variant grouping (`তেঁতুলিয়া` vs `তেতুলিয়া`, `বড়বিলা` vs `বরবিলা`).
4. **Search Index Performance**: Verified fast inverted-token JSON shard search without re-reading the source PDF file on every query. Restricted documents are excluded for unauthenticated visitors.
5. **AI Grounding**: Server-side `@google/genai` integration (`gemini-helium`) summarizes strictly from matched PDF snippets with mandatory verification disclaimers and zero fabricated data.
6. **cPanel Package & Installer**: Validated PHP 8.2 syntax structure across all API files, `.htaccess` storage lock rules, `install.php` environment checks, and Android Kotlin project structure.
7. **Known Hosting Constraints**: On HostNeko 5 GB shared hosting, chunked uploads support large PDFs, while OCR or CPU-heavy parsing of 500 MB–1 GB scanned PDFs requires either `pdftotext` CLI or pre-extracted text.
