import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  GeoTree,
  GeoVariant,
  IndexedRecord,
  PdfMetadata,
  PdfVisibility,
  ProcessingReport,
  SearchResponse,
  SearchResultItem,
} from '../src/types.ts';
import {
  appendLog,
  atomicWriteJson,
  formatBytes,
  getGeoTree,
  getGeoVariants,
  getPdfMetadata,
  listPdfMetadata,
  PATHS,
  readJson,
  safeResolveInside,
  sanitizeId,
  saveGeoTree,
  saveGeoVariants,
  savePdfMetadata,
  saveProcessingReport,
} from './storage.ts';

// --- Bangla & English Normalization ---

export function normalizeText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\u200c|\u200d|\ufeff/g, '')
    .replace(/[০১২৩৪৫৬৭৮৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\u0981]/g, '') // chandrabindu folding for variant matching
    .replace(/ড়/g, 'ড়')
    .replace(/ঢ়/g, 'ঢ়')
    .replace(/য়/g, 'য়')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForSearch(input: string): string {
  return normalizeText(input)
    .toLowerCase()
    .replace(/[।,.;:()[\]{}"'`|/\\!?]+/g, ' ')
    .replace(/র/g, 'র')
    .replace(/\s+/g, ' ')
    .trim();
}

// Phonetic/orthographic key for Bengali spelling variant detection
function variantKey(name: string): string {
  return normalizeForSearch(name)
    .replace(/[ড়ঢ়]/g, 'র')
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/ৈ/g, 'ে')
    .replace(/ৌ/g, 'ে')
    .replace(/শ|ষ/g, 'স')
    .replace(/ণ/g, 'ন')
    .replace(/ৎ/g, 'ত')
    .replace(/ং/g, 'ন')
    .replace(/\s+/g, '');
}

export function tokenize(input: string): string[] {
  const norm = normalizeForSearch(input);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter((t) => t.length >= 2);
  const tokens = new Set<string>(rawTokens);
  // Add short prefix n-grams for fast partial Bengali/English search
  for (const tok of rawTokens) {
    if (tok.length >= 4) {
      tokens.add(tok.slice(0, 3));
      tokens.add(tok.slice(0, 4));
    }
    if (tok.length >= 6) {
      tokens.add(tok.slice(0, 5));
    }
  }
  return Array.from(tokens);
}

// --- Real PDF Byte Extraction (pdfjs-dist + fallback stream decoder) ---

export async function extractPagesFromPdf(pdfPath: string): Promise<Array<{ pageNumber: number; text: string }>> {
  const buffer = fs.readFileSync(pdfPath);
  // Validate PDF magic header
  const header = buffer.subarray(0, 1024).toString('latin1');
  if (!header.includes('%PDF-')) {
    throw new Error('Uploaded file is not a valid PDF document (missing %PDF- header).');
  }

  const actualTextPages = extractActualTextBlocksFromRawPdf(buffer);
  const hasBengaliInActual = actualTextPages.some((p) => /[\u0980-\u09FF]/.test(p.text));

  try {
    // Dynamic import of pdfjs-dist legacy build for Node.js compatibility
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    // Copy bytes so pdfjs cannot detach the caller's Buffer
    const data = Uint8Array.from(buffer);
    const loadingTask = pdfjs.getDocument({
      data,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const pages: Array<{ pageNumber: number; text: string }> = [];

    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const textContent = await page.getTextContent();
      const linesMap = new Map<number, string[]>();

      for (const item of textContent.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>) {
        if (!item.str) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5] / 3) : 0;
        const bucket = linesMap.get(y) ?? [];
        bucket.push(item.str);
        linesMap.set(y, bucket);
      }

      const sortedKeys = Array.from(linesMap.keys()).sort((a, b) => b - a);
      const pageText = sortedKeys
        .map((k) => linesMap.get(k)!.join(' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');

      pages.push({ pageNumber: pageNo, text: pageText });
      page.cleanup();
    }

    if (typeof (doc as { cleanup?: () => Promise<void> }).cleanup === 'function') {
      await (doc as { cleanup: () => Promise<void> }).cleanup();
    }
    if (typeof (loadingTask as { destroy?: () => Promise<void> }).destroy === 'function') {
      await (loadingTask as { destroy: () => Promise<void> }).destroy();
    }

    const hasBengaliInPdfJs = pages.some((p) => /[\u0980-\u09FF]/.test(p.text));
    if (actualTextPages.length > 0 && ((!hasBengaliInPdfJs && hasBengaliInActual) || pages.every((p) => !p.text.trim()))) {
      return actualTextPages;
    }

    return pages;
  } catch (err) {
    if (actualTextPages.length > 0) return actualTextPages;
    throw new Error(`PDF extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function decodeHexUtf16Be(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 4) return '';
  const buf = Buffer.from(clean, 'hex');
  const start = buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff ? 2 : 0;
  let out = '';
  for (let i = start; i + 1 < buf.length; i += 2) {
    out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
  }
  return out;
}

function extractActualTextBlocksFromRawPdf(buffer: Buffer): Array<{ pageNumber: number; text: string }> {
  const raw = buffer.toString('latin1');
  const pages: Array<{ pageNumber: number; text: string }> = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  let pageNo = 1;

  while ((match = streamRegex.exec(raw)) !== null) {
    const body = match[1];
    const lines: string[] = [];

    // 1. UTF-16BE ActualText markers
    const actualRegex = /\/ActualText\s*<([0-9A-Fa-f\s]+)>/g;
    let am: RegExpExecArray | null;
    while ((am = actualRegex.exec(body)) !== null) {
      const decoded = decodeHexUtf16Be(am[1]).trim();
      if (decoded) lines.push(decoded);
    }

    // 2. Literal ASCII strings inside Tj/TJ if no ActualText
    if (lines.length === 0) {
      const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
      let tm: RegExpExecArray | null;
      while ((tm = tjRegex.exec(body)) !== null) {
        const cleaned = tm[1].replace(/\\([()\\])/g, '$1').trim();
        if (cleaned) lines.push(cleaned);
      }
    }

    if (lines.length > 0) {
      pages.push({ pageNumber: pageNo++, text: lines.join('\n') });
    }
  }

  return pages;
}

// --- Record & Geographic Extraction (Strict: Zero Hallucination) ---

interface ExtractedGeo {
  district?: string;
  upazila?: string;
  union?: string;
  village?: string;
}

function extractField(line: string, labels: string[]): string | undefined {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[|,;\\s])${escaped}\\s*[:\\-]\\s*([^|,;]+)`, 'i');
    const m = line.match(regex);
    if (m && m[1]) {
      const val = m[1].trim();
      if (val && val.length <= 80) return val;
    }
  }
  return undefined;
}

function parseLineToRecord(params: {
  line: string;
  pdfId: string;
  pdfTitle: string;
  pdfFileName: string;
  pageNumber: number;
  lineNumber: number;
  visibility: PdfVisibility;
  contextGeo: ExtractedGeo;
}): { record: IndexedRecord | null; updatedGeo: ExtractedGeo } {
  const cleaned = params.line.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 4) {
    return { record: null, updatedGeo: params.contextGeo };
  }

  const district = extractField(cleaned, ['জেলা', 'District', 'Zila']) || undefined;
  const upazila = extractField(cleaned, ['উপজেলা', 'Upazila', 'Thana', 'থানা']) || undefined;
  const union = extractField(cleaned, ['ইউনিয়ন', 'ইউনিয়ন', 'Union', 'Ward', 'ওয়ার্ড']) || undefined;
  const village = extractField(cleaned, ['গ্রাম', 'Village', 'Mouza', 'মৌজা', 'মহল্লা']) || undefined;

  const updatedGeo: ExtractedGeo = {
    district: district || params.contextGeo.district,
    upazila: upazila || params.contextGeo.upazila,
    union: union || params.contextGeo.union,
    village: village || params.contextGeo.village,
  };

  // Skip pure section header lines that only declare geo scope
  const hasGeoHeaderOnly = /^(জেলা|উপজেলা|ইউনিয়ন|ইউনিয়ন|গ্রাম|District|Upazila|Union|Village)\s*[:\-]/i.test(cleaned) && !cleaned.includes('|') && !/নাম|Name|Ref|ID|কোড/i.test(cleaned);
  if (hasGeoHeaderOnly) {
    return { record: null, updatedGeo };
  }

  const name = extractField(cleaned, ['নাম', 'Name', 'প্রতিষ্ঠান', 'Office', 'কেন্দ্র', 'Center', 'Record']);
  const nameEn = extractField(cleaned, ['NameEn', 'English', 'EN']);
  const refCode =
    extractField(cleaned, ['আইডি', 'ID', 'Ref', 'রেফারেন্স', 'কোড', 'Code', 'ক্রমিক', 'SL', 'No']) ||
    `P${params.pageNumber}-L${params.lineNumber}`;
  const guardianOrOrg = extractField(cleaned, ['অভিভাবক', 'দপ্তর', 'শাখা', 'Department', 'Org', 'ধরন', 'Type']);
  const recordType = extractField(cleaned, ['ধরন', 'Type', 'Category', 'বিভাগ']) || 'Directory Record';

  // Fallback for unstructured PDF lines so EVERY uploaded PDF is fully searchable
  const primaryName = name || cleaned.slice(0, 72);
  if (/^(পৃষ্ঠা|Page)\s+\d+/i.test(primaryName) || primaryName.startsWith('---')) {
    return { record: null, updatedGeo };
  }

  const record: IndexedRecord = {
    id: `${params.pdfId}_p${params.pageNumber}_l${params.lineNumber}`,
    pdfId: params.pdfId,
    pdfTitle: params.pdfTitle,
    pdfFileName: params.pdfFileName,
    pageNumber: params.pageNumber,
    lineNumber: params.lineNumber,
    refCode,
    primaryName,
    primaryNameEn: nameEn,
    recordType,
    guardianOrOrg,
    district: updatedGeo.district,
    upazila: updatedGeo.upazila,
    union: updatedGeo.union,
    village: updatedGeo.village,
    rawText: cleaned,
    verificationStatus: 'verified',
    visibility: params.visibility,
  };

  return { record, updatedGeo };
}

// --- Index File Schema ---

interface PdfIndexShard {
  pdfId: string;
  updatedAt: string;
  records: IndexedRecord[];
  invertedIndex: Record<string, number[]>; // normalized token -> record indices
}

function getIndexShardPath(pdfId: string): string {
  return safeResolveInside(PATHS.index, `index_${sanitizeId(pdfId)}.json`);
}

export function deletePdfIndexShard(pdfId: string): void {
  const shardPath = getIndexShardPath(pdfId);
  if (fs.existsSync(shardPath)) fs.unlinkSync(shardPath);
}

// --- Rebuild Global Geo Tree & Detect Spelling Variants ---

export function rebuildGlobalGeoAndVariants(): { geoTree: GeoTree; variants: GeoVariant[] } {
  const metas = listPdfMetadata().filter((m) => m.status === 'completed');
  const existingVariants = getGeoVariants();
  const resolvedMap = new Map<string, GeoVariant>();
  for (const v of existingVariants) {
    if (v.status !== 'pending') {
      resolvedMap.set(`${v.level}:${variantKey(v.canonical)}`, v);
    }
  }

  const districtMap = new Map<
    string,
    {
      count: number;
      upazilas: Map<
        string,
        {
          count: number;
          unions: Map<string, { count: number; villages: Map<string, number> }>;
        }
      >;
    }
  >();

  // Track raw spellings by phonetic variantKey
  const spellingBuckets: Record<'district' | 'upazila' | 'union' | 'village', Map<string, Map<string, { count: number; pdfId: string }>>> = {
    district: new Map(),
    upazila: new Map(),
    union: new Map(),
    village: new Map(),
  };

  const trackSpelling = (level: 'district' | 'upazila' | 'union' | 'village', raw: string | undefined, pdfId: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    const key = variantKey(trimmed);
    if (!key) return;
    const bucket = spellingBuckets[level].get(key) ?? new Map<string, { count: number; pdfId: string }>();
    const prev = bucket.get(trimmed) ?? { count: 0, pdfId };
    bucket.set(trimmed, { count: prev.count + 1, pdfId });
    spellingBuckets[level].set(key, bucket);
  };

  for (const meta of metas) {
    const shard = readJson<PdfIndexShard | null>(getIndexShardPath(meta.id), null);
    if (!shard) continue;

    for (const rec of shard.records) {
      const dName = rec.district?.trim();
      const uName = rec.upazila?.trim();
      const unName = rec.union?.trim();
      const vName = rec.village?.trim();

      trackSpelling('district', dName, meta.id);
      trackSpelling('upazila', uName, meta.id);
      trackSpelling('union', unName, meta.id);
      trackSpelling('village', vName, meta.id);

      if (!dName) continue;
      let dNode = districtMap.get(dName);
      if (!dNode) {
        dNode = { count: 0, upazilas: new Map() };
        districtMap.set(dName, dNode);
      }
      dNode.count++;

      if (!uName) continue;
      let uNode = dNode.upazilas.get(uName);
      if (!uNode) {
        uNode = { count: 0, unions: new Map() };
        dNode.upazilas.set(uName, uNode);
      }
      uNode.count++;

      if (!unName) continue;
      let unNode = uNode.unions.get(unName);
      if (!unNode) {
        unNode = { count: 0, villages: new Map() };
        uNode.unions.set(unName, unNode);
      }
      unNode.count++;

      if (!vName) continue;
      unNode.villages.set(vName, (unNode.villages.get(vName) ?? 0) + 1);
    }
  }

  // Build variants list
  const detectedVariants: GeoVariant[] = [];
  (['district', 'upazila', 'union', 'village'] as const).forEach((level) => {
    for (const [key, map] of spellingBuckets[level].entries()) {
      if (map.size > 1) {
        const sorted = Array.from(map.entries()).sort((a, b) => b[1].count - a[1].count);
        const canonical = sorted[0][0];
        const prior = resolvedMap.get(`${level}:${key}`);
        detectedVariants.push({
          id: `var_${level}_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 8)}`,
          level,
          canonical,
          variants: sorted.map(([s]) => s),
          occurrences: sorted.reduce((sum, [, info]) => sum + info.count, 0),
          status: prior ? prior.status : 'pending',
          pdfId: sorted[0][1].pdfId,
          detectedAt: prior ? prior.detectedAt : new Date().toISOString(),
        });
      }
    }
  });

  // Assemble GeoTree
  const districts: GeoTree['districts'] = [];
  const upazilaSet = new Set<string>();
  const unionSet = new Set<string>();
  const villageSet = new Set<string>();

  for (const [dName, dNode] of districtMap.entries()) {
    const upazilas: GeoTree['districts'][0]['upazilas'] = [];
    for (const [uName, uNode] of dNode.upazilas.entries()) {
      upazilaSet.add(`${dName}::${uName}`);
      const unions: GeoTree['districts'][0]['upazilas'][0]['unions'] = [];
      for (const [unName, unNode] of uNode.unions.entries()) {
        unionSet.add(`${dName}::${uName}::${unName}`);
        const villages = Array.from(unNode.villages.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([vName]) => {
            villageSet.add(`${dName}::${uName}::${unName}::${vName}`);
            return { name: vName, count: unNode.villages.get(vName) ?? 1, verified: true };
          });
        unions.push({
          name: unName,
          count: unNode.count,
          verified: !detectedVariants.some((v) => v.status === 'pending' && v.level === 'union' && v.variants.includes(unName)),
          villages,
        });
      }
      unions.sort((a, b) => a.name.localeCompare(b.name));
      upazilas.push({
        name: uName,
        count: uNode.count,
        verified: !detectedVariants.some((v) => v.status === 'pending' && v.level === 'upazila' && v.variants.includes(uName)),
        unions,
      });
    }
    upazilas.sort((a, b) => a.name.localeCompare(b.name));
    districts.push({
      name: dName,
      count: dNode.count,
      verified: !detectedVariants.some((v) => v.status === 'pending' && v.level === 'district' && v.variants.includes(dName)),
      upazilas,
    });
  }
  districts.sort((a, b) => a.name.localeCompare(b.name));

  const geoTree: GeoTree = {
    districts,
    totals: {
      districts: districts.length,
      upazilas: upazilaSet.size,
      unions: unionSet.size,
      villages: villageSet.size,
    },
  };

  saveGeoTree(geoTree);
  saveGeoVariants(detectedVariants);
  return { geoTree, variants: detectedVariants };
}

// --- Full Processing Pipeline ---

export async function processPdfById(pdfId: string): Promise<{ meta: PdfMetadata; report: ProcessingReport }> {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  const meta = getPdfMetadata(pdfId);
  if (!meta) throw new Error('PDF metadata not found');

  const pdfPath = safeResolveInside(PATHS.pdfs, `${sanitizeId(pdfId)}.pdf`);
  if (!fs.existsSync(pdfPath)) throw new Error('PDF file not found in storage');

  meta.status = 'processing';
  meta.progress = 15;
  meta.errorMessage = undefined;
  savePdfMetadata(meta);

  appendLog({
    level: 'info',
    category: 'process',
    message: `Started processing ${meta.fileName} (${meta.sizeFormatted})`,
  });

  try {
    const pages = await extractPagesFromPdf(pdfPath);
    meta.progress = 50;
    meta.pageCount = pages.length;
    savePdfMetadata(meta);

    let rawCharacters = 0;
    let cleanedCharacters = 0;
    const records: IndexedRecord[] = [];
    const seenFingerprints = new Map<string, number>();
    let duplicateCount = 0;

    const districtSet = new Set<string>();
    const upazilaSet = new Set<string>();
    const unionSet = new Set<string>();
    const villageSet = new Set<string>();

    let contextGeo: ExtractedGeo = {};

    for (const page of pages) {
      rawCharacters += page.text.length;
      const lines = page.text
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l.length > 0);

      for (let i = 0; i < lines.length; i++) {
        cleanedCharacters += lines[i].length;
        const parsed = parseLineToRecord({
          line: lines[i],
          pdfId: meta.id,
          pdfTitle: meta.title,
          pdfFileName: meta.fileName,
          pageNumber: page.pageNumber,
          lineNumber: i + 1,
          visibility: meta.visibility,
          contextGeo,
        });
        contextGeo = parsed.updatedGeo;
        if (!parsed.record) continue;

        const rec = parsed.record;
        const fingerprint = normalizeForSearch(`${rec.primaryName}|${rec.district || ''}|${rec.upazila || ''}|${rec.village || ''}`);
        if (seenFingerprints.has(fingerprint)) {
          rec.isDuplicate = true;
          rec.verificationStatus = 'duplicate_flagged';
          duplicateCount++;
        } else {
          seenFingerprints.set(fingerprint, records.length);
        }

        if (rec.district) districtSet.add(rec.district);
        if (rec.upazila) upazilaSet.add(rec.upazila);
        if (rec.union) unionSet.add(rec.union);
        if (rec.village) villageSet.add(rec.village);

        records.push(rec);
      }
    }

    meta.progress = 80;
    savePdfMetadata(meta);

    // Build fast inverted token index
    const invertedIndex: Record<string, number[]> = {};
    for (let idx = 0; idx < records.length; idx++) {
      const rec = records[idx];
      const searchable = [
        rec.primaryName,
        rec.primaryNameEn || '',
        rec.refCode,
        rec.guardianOrOrg || '',
        rec.district || '',
        rec.upazila || '',
        rec.union || '',
        rec.village || '',
        rec.rawText,
      ].join(' ');
      for (const token of tokenize(searchable)) {
        const list = invertedIndex[token];
        if (!list) {
          invertedIndex[token] = [idx];
        } else if (list[list.length - 1] !== idx) {
          list.push(idx);
        }
      }
    }

    const shard: PdfIndexShard = {
      pdfId: meta.id,
      updatedAt: new Date().toISOString(),
      records,
      invertedIndex,
    };
    atomicWriteJson(getIndexShardPath(meta.id), shard);

    // Update metadata
    meta.status = 'completed';
    meta.progress = 100;
    meta.processedAt = new Date().toISOString();
    meta.recordCount = records.length;
    meta.uniqueRecordCount = records.length - duplicateCount;
    meta.duplicateCount = duplicateCount;
    savePdfMetadata(meta);

    // Rebuild global geo & detect spelling variants
    const { variants } = rebuildGlobalGeoAndVariants();
    const pendingVariants = variants.filter((v) => v.status === 'pending').length;

    meta.geoSummary = {
      districts: districtSet.size,
      upazilas: upazilaSet.size,
      unions: unionSet.size,
      villages: villageSet.size,
      variantsPending: pendingVariants,
    };
    savePdfMetadata(meta);

    const completedAt = new Date().toISOString();
    const report: ProcessingReport = {
      pdfId: meta.id,
      fileName: meta.fileName,
      startedAt,
      completedAt,
      durationMs: Date.now() - startMs,
      pagesScanned: pages.length,
      rawCharacters,
      cleanedCharacters,
      recordsIdentified: records.length,
      duplicatesDetected: duplicateCount,
      geoDetected: {
        districts: Array.from(districtSet),
        upazilas: Array.from(upazilaSet),
        unions: Array.from(unionSet),
        villages: Array.from(villageSet),
      },
      spellingVariantsFlagged: pendingVariants,
      indexTokenCount: Object.keys(invertedIndex).length,
      notes: [
        records.length === 0
          ? 'No selectable text records found. If this PDF is image-scanned, OCR preprocessing is required before indexing.'
          : `Indexed ${records.length} records across ${pages.length} pages into ${Object.keys(invertedIndex).length} searchable tokens.`,
        duplicateCount > 0 ? `${duplicateCount} potential duplicate records flagged for admin verification.` : 'No exact duplicate records detected.',
        pendingVariants > 0
          ? `${pendingVariants} geographic spelling variant groups flagged for review.`
          : 'No conflicting geographic spellings found.',
      ],
    };

    saveProcessingReport(report);

    appendLog({
      level: 'info',
      category: 'process',
      message: `Completed indexing ${meta.fileName}: ${records.length} records, ${pages.length} pages, ${report.durationMs}ms`,
    });

    return { meta, report };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    meta.status = 'failed';
    meta.progress = 0;
    meta.errorMessage = msg;
    savePdfMetadata(meta);

    appendLog({
      level: 'error',
      category: 'process',
      message: `Failed processing ${meta.fileName}: ${msg}`,
    });
    throw err;
  }
}

// --- Fast Inverted-Index Search (Never re-reads full PDF!) ---

export function searchIndex(params: {
  query: string;
  mode?: string;
  district?: string;
  upazila?: string;
  union?: string;
  village?: string;
  pdfId?: string;
  page?: number;
  limit?: number;
  includeRestricted: boolean;
}): SearchResponse {
  const startMs = Date.now();
  const queryRaw = (params.query || '').trim();
  const queryNorm = normalizeForSearch(queryRaw);
  const mode = params.mode || 'name';
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));

  const metas = listPdfMetadata().filter((m) => m.status === 'completed');
  let restrictedHiddenCount = 0;

  const queryTokens = tokenize(queryRaw);
  const primaryQueryTokens = queryNorm.split(' ').filter((t) => t.length >= 2);

  const filterDistrict = params.district?.trim() || '';
  const filterUpazila = params.upazila?.trim() || '';
  const filterUnion = params.union?.trim() || '';
  const filterVillage = params.village?.trim() || '';

  const matches: SearchResultItem[] = [];
  const suggestionSet = new Set<string>();

  for (const meta of metas) {
    if (params.pdfId && meta.id !== params.pdfId) continue;

    const shard = readJson<PdfIndexShard | null>(getIndexShardPath(meta.id), null);
    if (!shard) continue;

    if (meta.visibility === 'restricted' && !params.includeRestricted) {
      restrictedHiddenCount += shard.records.length;
      continue;
    }

    let candidateIndices: number[] | null = null;
    if (queryNorm.length > 0 && mode !== 'exact') {
      const hitSets = primaryQueryTokens
        .map((t) => shard.invertedIndex[t] || shard.invertedIndex[t.slice(0, 3)] || [])
        .filter((arr) => arr.length > 0);

      if (hitSets.length > 0) {
        const unionIds = new Set<number>();
        for (const arr of hitSets) {
          for (const idx of arr) unionIds.add(idx);
        }
        candidateIndices = Array.from(unionIds);
      } else {
        // Fallback linear scan over indexed JSON shard (still NEVER reads the PDF file)
        candidateIndices = shard.records.map((_, i) => i);
      }
    } else {
      candidateIndices = shard.records.map((_, i) => i);
    }

    for (const idx of candidateIndices) {
      const rec = shard.records[idx];
      if (!rec) continue;

      if (filterDistrict && normalizeForSearch(rec.district || '') !== normalizeForSearch(filterDistrict)) continue;
      if (filterUpazila && normalizeForSearch(rec.upazila || '') !== normalizeForSearch(filterUpazila)) continue;
      if (filterUnion && normalizeForSearch(rec.union || '') !== normalizeForSearch(filterUnion)) continue;
      if (filterVillage && normalizeForSearch(rec.village || '') !== normalizeForSearch(filterVillage)) continue;

      const haystack = normalizeForSearch(
        `${rec.primaryName} ${rec.primaryNameEn || ''} ${rec.refCode} ${rec.guardianOrOrg || ''} ${rec.district || ''} ${rec.upazila || ''} ${rec.union || ''} ${rec.village || ''} ${rec.rawText}`
      );
      const nameNorm = normalizeForSearch(`${rec.primaryName} ${rec.primaryNameEn || ''}`);
      const refNorm = normalizeForSearch(rec.refCode);

      let confidence = 0;
      let matchReason = 'Geo filter';

      if (!queryNorm) {
        confidence = 82;
        matchReason = 'Area filter match';
      } else if (mode === 'exact') {
        if (nameNorm === queryNorm || refNorm === queryNorm || haystack.includes(queryNorm)) {
          confidence = nameNorm === queryNorm || refNorm === queryNorm ? 98 : 90;
          matchReason = 'Exact text match';
        } else {
          continue;
        }
      } else if (mode === 'id') {
        if (refNorm === queryNorm) {
          confidence = 99;
          matchReason = 'Exact reference ID match';
        } else if (refNorm.includes(queryNorm) || haystack.includes(queryNorm)) {
          confidence = 86;
          matchReason = 'Partial reference ID match';
        } else {
          continue;
        }
      } else {
        // Name / Partial / Advanced match scoring
        if (nameNorm === queryNorm) {
          confidence = 98;
          matchReason = 'Exact name match';
        } else if (nameNorm.includes(queryNorm)) {
          confidence = 92;
          matchReason = 'Name phrase match';
        } else if (haystack.includes(queryNorm)) {
          confidence = 85;
          matchReason = 'Record phrase match';
        } else {
          const matchedToks = primaryQueryTokens.filter((t) => haystack.includes(t) || variantKey(haystack).includes(variantKey(t)));
          if (matchedToks.length === 0) continue;
          const ratio = matchedToks.length / Math.max(1, primaryQueryTokens.length);
          confidence = Math.round(52 + ratio * 34);
          matchReason =
            ratio === 1
              ? 'All query terms matched'
              : `Matched ${matchedToks.length}/${primaryQueryTokens.length} terms`;
        }
      }

      if (rec.verificationStatus === 'duplicate_flagged') {
        confidence = Math.max(40, confidence - 6);
      }

      matches.push({
        ...rec,
        visibility: meta.visibility,
        matchConfidence: Math.min(99, confidence),
        matchReason,
        highlightTerms: Array.from(new Set([...primaryQueryTokens, ...queryTokens.slice(0, 4)])),
      });

      if (suggestionSet.size < 6 && rec.primaryName) {
        suggestionSet.add(rec.primaryName);
      }
    }
  }

  matches.sort((a, b) => b.matchConfidence - a.matchConfidence || a.pageNumber - b.pageNumber);

  const total = matches.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  const pageItems = matches.slice(offset, offset + limit);

  return {
    query: queryRaw,
    mode,
    total,
    page,
    limit,
    totalPages,
    elapsedMs: Date.now() - startMs,
    results: pageItems,
    restrictedHiddenCount,
    suggestions: Array.from(suggestionSet),
    notice:
      restrictedHiddenCount > 0 && !params.includeRestricted
        ? `${restrictedHiddenCount} restricted records are hidden. Sign in with authorized admin access to search private documents.`
        : undefined,
  };
}

export function getSuggestions(prefix: string, includeRestricted: boolean): string[] {
  const norm = normalizeForSearch(prefix);
  const suggestions = new Set<string>();
  const metas = listPdfMetadata().filter((m) => m.status === 'completed');

  for (const meta of metas) {
    if (meta.visibility === 'restricted' && !includeRestricted) continue;
    const shard = readJson<PdfIndexShard | null>(getIndexShardPath(meta.id), null);
    if (!shard) continue;
    for (const rec of shard.records) {
      const candidates = [rec.primaryName, rec.refCode, rec.district, rec.upazila, rec.village].filter(Boolean) as string[];
      for (const c of candidates) {
        if (!norm || normalizeForSearch(c).includes(norm)) {
          suggestions.add(c);
        }
        if (suggestions.size >= 8) return Array.from(suggestions);
      }
    }
  }
  return Array.from(suggestions);
}

// --- Real Sample Archive PDF Generator (Non-PII Public Institutional Directory) ---

function toUtf16BeHex(str: string): string {
  const buf = Buffer.alloc(2 + str.length * 2);
  buf[0] = 0xfe;
  buf[1] = 0xff;
  for (let i = 0; i < str.length; i++) {
    buf.writeUInt16BE(str.charCodeAt(i), 2 + i * 2);
  }
  return buf.toString('hex').toUpperCase();
}

function escapePdfAscii(str: string): string {
  return str.replace(/[^\x20-\x7E]/g, ' ').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildMinimalUnicodePdf(pagesLines: string[][]): Buffer {
  // Valid PDF 1.4 with /ActualText UTF-16BE tags for exact Bengali/English extraction
  const objects: string[] = [];
  const addObj = (content: string) => {
    objects.push(content);
    return objects.length;
  };

  const fontObjId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];
  const pagesParentIdPlaceholder = objects.length + 1;
  addObj(''); // reserved for /Pages

  for (const lines of pagesLines) {
    let streamBody = 'BT\n/F1 10 Tf\n40 780 Td\n14 TL\n';
    for (const line of lines) {
      const hex = toUtf16BeHex(line);
      const ascii = escapePdfAscii(line).trim() || '.';
      streamBody += `/Span << /ActualText <${hex}> >> BDC (${ascii}) Tj EMC T*\n`;
    }
    streamBody += 'ET';
    const contentId = addObj(`<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesParentIdPlaceholder} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesParentIdPlaceholder - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesParentIdPlaceholder} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export async function ensureSampleArchiveIfEmpty(): Promise<void> {
  const existing = listPdfMetadata();
  if (existing.length > 0) return;

  const samplePages: string[][] = [
    [
      'MOMIN PDF SEARCH — Sample Public Institutional Directory (Non-PII Archive)',
      'আইডি: PUB-1001 | নাম: পঞ্চগড় সদর উপজেলা পরিষদ কার্যালয় | NameEn: Panchagarh Sadar Upazila Office | ধরন: Public Office | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: হাড়িভাসা | গ্রাম: হাড়িভাসা বাজার',
      'আইডি: PUB-1002 | নাম: হাড়িভাসা ইউনিয়ন তথ্য ও সেবা কেন্দ্র | NameEn: Haribhasa Union Digital Center | ধরন: Service Center | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: হাড়িভাসা | গ্রাম: ঘাগড়া',
      'আইডি: PUB-1003 | নাম: পঞ্চগড় সরকারি উচ্চ বিদ্যালয় গ্রন্থাগার | NameEn: Panchagarh Govt High School Library | ধরন: Education | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: পঞ্চগড় পৌরসভা | গ্রাম: ধাক্কামারা',
      'আইডি: PUB-1004 | নাম: কামাত কাজলদিঘী কমিউনিটি ক্লিনিক | NameEn: Kamat Kajoldighi Community Clinic | ধরন: Health Center | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: কামাত কাজলদিঘী | গ্রাম: কুচিয়ামোড়',
      'আইডি: PUB-1005 | নাম: চাকলাহাট কৃষি তথ্য কেন্দ্র | NameEn: Chaklahat Agriculture Info Center | ধরন: Agriculture | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: চাকলাহাট | গ্রাম: রত্নীবাড়ি',
      'আইডি: PUB-1006 | নাম: বোদা উপজেলা স্বাস্থ্য কমপ্লেক্স | NameEn: Boda Upazila Health Complex | ধরন: Health Center | জেলা: পঞ্চগড় | উপজেলা: বোদা | ইউনিয়ন: বোদা সদর | গ্রাম: বড়বিলা',
      'আইডি: PUB-1007 | নাম: বড়বিলা মাধ্যমিক বিদ্যালয় | NameEn: Borobila High School | ধরন: Education | জেলা: পঞ্চগড় | উপজেলা: বোদা | ইউনিয়ন: বোদা সদর | গ্রাম: বরবিলা',
      'আইডি: PUB-1008 | নাম: ময়দানদিঘী ইউনিয়ন পরিষদ কার্যালয় | NameEn: Moydandighi Union Parishad | ধরন: Public Office | জেলা: পঞ্চগড় | উপজেলা: বোদা | ইউনিয়ন: ময়দানদিঘী | গ্রাম: ময়দানদিঘী',
      'আইডি: PUB-1009 | নাম: পাঁচপীর কমিউনিটি পাঠাগার | NameEn: Pachpir Community Library | ধরন: Education | জেলা: পঞ্চগড় | উপজেলা: বোদা | ইউনিয়ন: পাঁচপীর | গ্রাম: বাকপুর',
      'আইডি: PUB-1010 | নাম: তেঁতুলিয়া পর্যটন তথ্য কেন্দ্র | NameEn: Tetulia Tourist Info Center | ধরন: Public Office | জেলা: পঞ্চগড় | উপজেলা: তেঁতুলিয়া | ইউনিয়ন: তেঁতুলিয়া সদর | গ্রাম: তেঁতুলিয়া বাজার',
    ],
    [
      'আইডি: PUB-1011 | নাম: বাংলাবান্ধা স্থলবন্দর সহায়তা ডেস্ক | NameEn: Banglabandha Land Port Help Desk | ধরন: Service Center | জেলা: পঞ্চগড় | উপজেলা: তেঁতুলিয়া | ইউনিয়ন: বাংলাবান্ধা | গ্রাম: বাংলাবান্ধা',
      'আইডি: PUB-1012 | নাম: তিরনইহাট ইউনিয়ন ডিজিটাল সেন্টার | NameEn: Tirnoihat Union Digital Center | ধরন: Service Center | জেলা: পঞ্চগড় | উপজেলা: তেতুলিয়া | ইউনিয়ন: তিরনইহাট | গ্রাম: শালবাহান',
      'আইডি: PUB-1013 | নাম: দেবীগঞ্জ উপজেলা কৃষি অফিস | NameEn: Debiganj Upazila Agriculture Office | ধরন: Agriculture | জেলা: পঞ্চগড় | উপজেলা: দেবীগঞ্জ | ইউনিয়ন: দেবীগঞ্জ সদর | গ্রাম: দেবীগঞ্জ বাজার',
      'আইডি: PUB-1014 | নাম: সুন্দরদিঘী কমিউনিটি ক্লিনিক | NameEn: Sundardighi Community Clinic | ধরন: Health Center | জেলা: পঞ্চগড় | উপজেলা: দেবীগঞ্জ | ইউনিয়ন: সুন্দরদিঘী | গ্রাম: বালাপাড়া',
      'আইডি: PUB-1015 | নাম: চিলাহাটি সরকারি প্রাথমিক বিদ্যালয় | NameEn: Chilahati Primary School | ধরন: Education | জেলা: পঞ্চগড় | উপজেলা: দেবীগঞ্জ | ইউনিয়ন: চিলাহাটি | গ্রাম: ভাউলাগঞ্জ',
      'আইডি: PUB-1016 | নাম: আটোয়ারী উপজেলা পরিষদ পাঠাগার | NameEn: Atwari Upazila Library | ধরন: Education | জেলা: পঞ্চগড় | উপজেলা: আটোয়ারী | ইউনিয়ন: মির্জাপুর | গ্রাম: মির্জাপুর',
      'আইডি: PUB-1017 | নাম: তোড়িয়া ইউনিয়ন স্বাস্থ্য কেন্দ্র | NameEn: Toria Union Health Center | ধরন: Health Center | জেলা: পঞ্চগড় | উপজেলা: আটোয়ারী | ইউনিয়ন: তোড়িয়া | গ্রাম: দামোর',
      'আইডি: PUB-1018 | নাম: পঞ্চগড় সদর উপজেলা পরিষদ কার্যালয় | NameEn: Panchagarh Sadar Upazila Office | ধরন: Public Office | জেলা: পঞ্চগড় | উপজেলা: পঞ্চগড় সদর | ইউনিয়ন: হাড়িভাসা | গ্রাম: হাড়িভাসা বাজার',
      'আইডি: PUB-1019 | নাম: ঠাকুরগাঁও জেলা তথ্য অফিস | NameEn: Thakurgaon District Info Office | ধরন: Public Office | জেলা: ঠাকুরগাঁও | উপজেলা: ঠাকুরগাঁও সদর | ইউনিয়ন: রহিমানপুর | গ্রাম: রহিমানপুর',
      'আইডি: PUB-1020 | নাম: বালিয়াডাঙ্গী কৃষি সহায়তা কেন্দ্র | NameEn: Baliadangi Agriculture Help Center | ধরন: Agriculture | জেলা: ঠাকুরগাঁও | উপজেলা: বালিয়াডাঙ্গী | ইউনিয়ন: আমজানখোর | গ্রাম: আমজানখোর',
    ],
    [
      'আইডি: PUB-1021 | নাম: দিনাজপুর কেন্দ্রীয় পাঠাগার | NameEn: Dinajpur Central Library | ধরন: Education | জেলা: দিনাজপুর | উপজেলা: দিনাজপুর সদর | ইউনিয়ন: চেহেলগাজী | গ্রাম: গোপালগঞ্জ',
      'আইডি: PUB-1022 | নাম: বীরগঞ্জ উপজেলা স্বাস্থ্য কমপ্লেক্স | NameEn: Birganj Health Complex | ধরন: Health Center | জেলা: দিনাজপুর | উপজেলা: বীরগঞ্জ | ইউনিয়ন: সুজালপুর | গ্রাম: মরিচা',
      'আইডি: PUB-1023 | নাম: নীলফামারী জেলা নাগরিক সেবা কেন্দ্র | NameEn: Nilphamari Citizen Service Center | ধরন: Service Center | জেলা: নীলফামারী | উপজেলা: নীলফামারী সদর | ইউনিয়ন: ইটাখোলা | গ্রাম: কানিয়ালখাতা',
      'আইডি: PUB-1024 | নাম: সৈয়দপুর রেলওয়ে ঐতিহ্য জাদুঘর | NameEn: Saidpur Railway Heritage Center | ধরন: Culture | জেলা: নীলফামারী | উপজেলা: সৈয়দপুর | ইউনিয়ন: কাশিরাম বেলপুকুর | গ্রাম: বেলপুকুর',
      'আইডি: PUB-1025 | নাম: রংপুর বিভাগীয় বিজ্ঞান গ্রন্থাগার | NameEn: Rangpur Divisional Science Library | ধরন: Education | জেলা: রংপুর | উপজেলা: রংপুর সদর | ইউনিয়ন: সদ্যপুস্কুরিণী | গ্রাম: পালিচড়া',
    ],
  ];

  const pdfBuffer = buildMinimalUnicodePdf(samplePages);
  const pdfId = 'pdf_sample_public_2026';
  const filePath = safeResolveInside(PATHS.pdfs, `${pdfId}.pdf`);
  fs.writeFileSync(filePath, pdfBuffer);

  const checksum = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
  const meta: PdfMetadata = {
    id: pdfId,
    title: 'Public Institutional Directory 2026 (Sample Archive)',
    fileName: 'Public_Directory_2026.pdf',
    sizeBytes: pdfBuffer.length,
    sizeFormatted: formatBytes(pdfBuffer.length),
    pageCount: samplePages.length,
    recordCount: 0,
    uniqueRecordCount: 0,
    duplicateCount: 0,
    visibility: 'public',
    status: 'queued',
    progress: 0,
    uploadedAt: new Date().toISOString(),
    uploadedBy: 'system-sample',
    checksumSha256: checksum,
    description:
      'Non-PII sample public office and institutional directory PDF pre-indexed to demonstrate live PDF text extraction, Bangla/English search, automatic geographic detection, duplicate flagging, and spelling variant verification.',
    sampleNotice: 'Sample non-PII public archive. Upload your own PDF from the Admin Panel to index real documents.',
    geoSummary: { districts: 0, upazilas: 0, unions: 0, villages: 0, variantsPending: 0 },
  };
  savePdfMetadata(meta);
  await processPdfById(pdfId);
}

export function getGeoTotals() {
  return getGeoTree().totals;
}
