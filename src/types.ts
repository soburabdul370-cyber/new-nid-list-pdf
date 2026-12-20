export type UserRole = 'super_admin' | 'admin' | 'reviewer' | 'viewer';

export type PdfVisibility = 'public' | 'restricted';

export type PdfStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface PdfMetadata {
  id: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  sizeFormatted: string;
  pageCount: number;
  recordCount: number;
  uniqueRecordCount: number;
  duplicateCount: number;
  visibility: PdfVisibility;
  status: PdfStatus;
  progress: number;
  uploadedAt: string;
  uploadedBy: string;
  processedAt?: string;
  checksumSha256: string;
  description?: string;
  sampleNotice?: string;
  geoSummary: {
    districts: number;
    upazilas: number;
    unions: number;
    villages: number;
    variantsPending: number;
  };
  errorMessage?: string;
}

export interface ProcessingReport {
  pdfId: string;
  fileName: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  pagesScanned: number;
  rawCharacters: number;
  cleanedCharacters: number;
  recordsIdentified: number;
  duplicatesDetected: number;
  geoDetected: {
    districts: string[];
    upazilas: string[];
    unions: string[];
    villages: string[];
  };
  spellingVariantsFlagged: number;
  indexTokenCount: number;
  notes: string[];
}

export interface IndexedRecord {
  id: string;
  pdfId: string;
  pdfTitle: string;
  pdfFileName: string;
  pageNumber: number;
  lineNumber: number;
  refCode: string;
  primaryName: string;
  primaryNameEn?: string;
  recordType: string;
  guardianOrOrg?: string;
  district?: string;
  upazila?: string;
  union?: string;
  village?: string;
  rawText: string;
  verificationStatus: 'verified' | 'needs_review' | 'duplicate_flagged';
  visibility: PdfVisibility;
  isDuplicate?: boolean;
}

export interface SearchResultItem extends IndexedRecord {
  matchConfidence: number;
  matchReason: string;
  highlightTerms: string[];
}

export interface SearchResponse {
  query: string;
  mode: string;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  elapsedMs: number;
  results: SearchResultItem[];
  restrictedHiddenCount: number;
  suggestions: string[];
  notice?: string;
}

export interface GeoTree {
  districts: Array<{
    name: string;
    count: number;
    verified: boolean;
    upazilas: Array<{
      name: string;
      count: number;
      verified: boolean;
      unions: Array<{
        name: string;
        count: number;
        verified: boolean;
        villages: Array<{
          name: string;
          count: number;
          verified: boolean;
        }>;
      }>;
    }>;
  }>;
  totals: {
    districts: number;
    upazilas: number;
    unions: number;
    villages: number;
  };
}

export interface GeoVariant {
  id: string;
  level: 'district' | 'upazila' | 'union' | 'village';
  canonical: string;
  variants: string[];
  occurrences: number;
  status: 'pending' | 'merged' | 'kept_separate';
  pdfId: string;
  detectedAt: string;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  mode: string;
  district?: string;
  upazila?: string;
  union?: string;
  village?: string;
  resultCount: number;
  timestamp: string;
  relativeTime?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  mustChangePassword: boolean;
  canViewRestricted: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface SystemSettings {
  siteName: string;
  siteSubtitle: string;
  maxUploadSizeMb: number;
  chunkSizeMb: number;
  allowPublicSearch: boolean;
  allowRestrictedPublicMetadata: boolean;
  requireLoginForDownloads: boolean;
  defaultLanguage: 'bn' | 'en';
  aiVerificationEnabled: boolean;
  retentionDays: number;
  rateLimitPerMinute: number;
  updatedAt: string;
}

export interface SystemStatus {
  readinessPercent: number;
  engineStatus: 'active' | 'busy' | 'error';
  geoStatus: 'ready' | 'empty' | 'updating';
  searchStatus: 'active' | 'rebuilding';
  totalPdfs: number;
  publicPdfs: number;
  restrictedPdfs: number;
  totalRecords: number;
  processedPercent: number;
  storageUsedBytes: number;
  storageUsedFormatted: string;
  storageQuotaBytes: number;
  aiConfigured: boolean;
  phpPackageReady: boolean;
  uptimeSeconds: number;
  geoTotals: {
    districts: number;
    upazilas: number;
    unions: number;
    villages: number;
  };
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  category: 'upload' | 'process' | 'auth' | 'search' | 'system' | 'backup';
  message: string;
}

export interface BackupEntry {
  name: string;
  createdAt: string;
  sizeBytes: number;
  sizeFormatted: string;
  pdfMetadataCount: number;
  recordCount: number;
}
