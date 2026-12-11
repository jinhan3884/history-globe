/**
 * Project Alexandria — Shared Collection Infrastructure
 *
 * Reusable helpers for No.3a/3b/3c source collection:
 *   - retryWithBackoff (bounded, exponential, jitter, Retry-After)
 *   - sleep / parseRetryAfter
 *   - Classify HTTP errors (SUCCESS / RETRYABLE / PERMANENT / RATE_LIMITED)
 *   - Batch checkpoint ledger (per-entity progress, resumable)
 *   - validateCacheFingerprint
 *
 * Single-process, file-based, deterministic. No Redis/message broker.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// Retry configuration
// ---------------------------------------------------------------------------

export interface RetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** Global request delay for pacing (not per-retry). */
  requestDelayMs: number;
}

export const DEFAULT_RETRY: RetryConfig = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  requestDelayMs: 200,
};

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

export type RetryDecision =
  | 'SUCCESS'
  | 'RETRYABLE_ERROR'
  | 'PERMANENT_ERROR'
  | 'RATE_LIMITED';

/**
 * Classify an HTTP response status for retry logic.
 */
export function classifyResponse(
  status: number,
): RetryDecision {
  if (status >= 200 && status < 300) return 'SUCCESS';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 408 || status === 502 || status === 503 || status === 504) {
    return 'RETRYABLE_ERROR';
  }
  if (status >= 500) return 'RETRYABLE_ERROR';
  // 4xx client errors (excluding 408/429) are permanent
  if (status >= 400) return 'PERMANENT_ERROR';
  return 'PERMANENT_ERROR';
}

/**
 * Classify a thrown Error for retry logic.
 */
export function classifyError(error: unknown): RetryDecision {
  if (error instanceof TypeError && error.message === 'fetch failed') {
    return 'RETRYABLE_ERROR';
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return 'RETRYABLE_ERROR';
  }
  // Network / DNS errors are retryable
  if (error instanceof Error && /network|econnrefused|enotfound|timeout/i.test(error.message)) {
    return 'RETRYABLE_ERROR';
  }
  return 'PERMANENT_ERROR';
}

// ---------------------------------------------------------------------------
// Retry-After parsing
// ---------------------------------------------------------------------------

/**
 * Parse Retry-After header value.
 * Returns delay in milliseconds, or null if unparseable.
 */
export function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = parseInt(value, 10);
  if (!isNaN(seconds) && seconds > 0) {
    return seconds * 1000;
  }
  // HTTP-date format — not implemented; return null to fall back to default backoff
  return null;
}

// ---------------------------------------------------------------------------
// Sleep
// ---------------------------------------------------------------------------

/**
 * Create a promise together with its captured resolve/reject functions.
 * Local equivalent of Promise.withResolvers, which is not in the ES2023 lib.
 */
function withResolvers<T>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Promise-based delay.
 */
export function sleep(ms: number): Promise<void> {
  const { promise, resolve } = withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

// ---------------------------------------------------------------------------
// Retry with exponential backoff + jitter
// ---------------------------------------------------------------------------

export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** Called before each attempt (for pacing between requests). */
  onBeforeAttempt?: (attempt: number) => Promise<void>;
}

/**
 * Execute an async operation with bounded retry and exponential backoff + jitter.
 *
 * - Classifies each error/response
 * - Respects Retry-After header when provided by the response
 * - Never retries PERMANENT_ERROR
 * - Strikes a balance between fast retry and polite backoff
 */
export async function retryWithBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<{ result: T | null; error: unknown | null; attempts: number }> {
  const { maxRetries, baseDelayMs, maxDelayMs } = options;
  let lastError: unknown = null;
  let attempts = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts++;
    if (options.onBeforeAttempt) {
      await options.onBeforeAttempt(attempt);
    }
    try {
      const result = await fn(attempt);
      return { result, error: null, attempts };
    } catch (err) {
      lastError = err;
      const decision = classifyError(err);
      if (decision === 'PERMANENT_ERROR' || attempt >= maxRetries) {
        return { result: null, error: err, attempts };
      }
      // Compute delay with exponential backoff + jitter
      const delay = Math.min(
        baseDelayMs * Math.pow(2, attempt) + Math.random() * baseDelayMs,
        maxDelayMs,
      );
      await sleep(delay);
    }
  }

  return { result: null, error: lastError, attempts };
}

/**
 * Execute an HTTP fetch with bounded retry.
 * Wraps fetch() calls with retryWithBackoff logic.
 */
export async function fetchWithRetry(
  url: string,
  config: RetryConfig,
  fetchFn: (url: string, init?: RequestInit) => Promise<Response> = globalThis.fetch,
  init?: RequestInit,
): Promise<Response | null> {
  const { result, error } = await retryWithBackoff<Response>(
    async (attempt) => {
      const res = await fetchFn(url, init);
      const decision = classifyResponse(res.status);
      if (decision === 'SUCCESS') return res;
      // RATE_LIMITED — apply Retry-After if available
      if (decision === 'RATE_LIMITED') {
        const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
        const waitMs = retryAfter ?? Math.min(
          config.baseDelayMs * Math.pow(2, attempt),
          config.maxDelayMs,
        );
        await sleep(waitMs);
      }
      if (decision === 'PERMANENT_ERROR') {
        throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, permanent: true });
      }
      throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, retryable: true });
    },
    {
      maxRetries: config.maxRetries,
      baseDelayMs: config.baseDelayMs,
      maxDelayMs: config.maxDelayMs,
    },
  );

  if (error) {
    const err = error as Error & { status?: number; permanent?: boolean };
    if (err.permanent) return null; // Permanent error — no retry
    return null; // All retries exhausted
  }

  return result ?? null;
}

// ---------------------------------------------------------------------------
// Batch checkpoint ledger
// ---------------------------------------------------------------------------

export type CheckpointStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETE'
  | 'RETRY'
  | 'FAILED'
  | 'SKIPPED_CACHE_VALID';

export interface CheckpointEntry {
  entityId: string;
  source: 'wikipedia' | 'wikidata' | 'ohm';
  status: CheckpointStatus;
  attemptCount: number;
  lastAttemptAt: string | null;
  completedAt: string | null;
  sourceRevision: string | null;
  outputPath: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface CheckpointLedger {
  version: number;
  source: CheckpointEntry['source'];
  generatedAt: string;
  updatedAt: string;
  entries: CheckpointEntry[];
}

/**
 * Load a checkpoint ledger from disk.
 * Returns an empty ledger when the file does not exist.
 */
export function loadCheckpoint(
  path: string,
  source: CheckpointEntry['source'],
): CheckpointLedger {
  if (!existsSync(path)) {
    return {
      version: 1,
      source,
      generatedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      entries: [],
    };
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as CheckpointLedger;
  } catch {
    return {
      version: 1,
      source,
      generatedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      entries: [],
    };
  }
}

/**
 * Find a checkpoint entry by entity ID.
 */
export function findCheckpoint(
  ledger: CheckpointLedger,
  entityId: string,
): CheckpointEntry | undefined {
  return ledger.entries.find((e) => e.entityId === entityId);
}

/**
 * Upsert a checkpoint entry and persist the ledger.
 */
export function updateCheckpoint(
  ledger: CheckpointLedger,
  entry: CheckpointEntry,
  path: string,
): CheckpointLedger {
  const idx = ledger.entries.findIndex(
    (e) => e.entityId === entry.entityId,
  );
  if (idx >= 0) {
    ledger.entries[idx] = entry;
  } else {
    ledger.entries.push(entry);
  }
  ledger.updatedAt = new Date().toISOString();
  const dir = path.slice(0, path.lastIndexOf('\\') >= 0 ? path.lastIndexOf('\\') : path.lastIndexOf('/'));
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path, JSON.stringify(ledger, null, 2));
  return ledger;
}

/**
 * Mark a checkpoint entry as IN_PROGRESS.
 */
export function markInProgress(
  ledger: CheckpointLedger,
  entityId: string,
  path: string,
  attemptCount: number,
): CheckpointLedger {
  return updateCheckpoint(
    ledger,
    {
      entityId,
      source: ledger.source,
      status: 'IN_PROGRESS',
      attemptCount,
      lastAttemptAt: new Date().toISOString(),
      completedAt: null,
      sourceRevision: null,
      outputPath: null,
      errorCode: null,
      errorMessage: null,
    },
    path,
  );
}

/**
 * Mark a checkpoint entry as COMPLETE.
 */
export function markComplete(
  ledger: CheckpointLedger,
  entityId: string,
  path: string,
  sourceRevision: string | null,
  outputPath: string | null,
): CheckpointLedger {
  return updateCheckpoint(
    ledger,
    {
      entityId,
      source: ledger.source,
      status: 'COMPLETE',
      attemptCount: 0,
      lastAttemptAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      sourceRevision,
      outputPath,
      errorCode: null,
      errorMessage: null,
    },
    path,
  );
}

/**
 * Mark a checkpoint entry as FAILED.
 */
export function markFailure(
  ledger: CheckpointLedger,
  entityId: string,
  path: string,
  errorCode: string | null,
  errorMessage: string | null,
): CheckpointLedger {
  return updateCheckpoint(
    ledger,
    {
      entityId,
      source: ledger.source,
      status: 'FAILED',
      attemptCount: 0,
      lastAttemptAt: new Date().toISOString(),
      completedAt: null,
      sourceRevision: null,
      outputPath: null,
      errorCode,
      errorMessage,
    },
    path,
  );
}

/**
 * Mark a checkpoint entry as SKIPPED_CACHE_VALID (cache hit, no fetch needed).
 */
export function markCacheValid(
  ledger: CheckpointLedger,
  entityId: string,
  path: string,
): CheckpointLedger {
  return updateCheckpoint(
    ledger,
    {
      entityId,
      source: ledger.source,
      status: 'SKIPPED_CACHE_VALID',
      attemptCount: 0,
      lastAttemptAt: null,
      completedAt: new Date().toISOString(),
      sourceRevision: null,
      outputPath: null,
      errorCode: null,
      errorMessage: null,
    },
    path,
  );
}

// ---------------------------------------------------------------------------
// Cache fingerprint validation
// ---------------------------------------------------------------------------

/**
 * Compute SHA-256 fingerprint of a file.
 */
export function fileFingerprint(filePath: string): string | null {
  if (!existsSync(filePath)) return null;
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

/**
 * Validate that a cached file's checksum matches expectations.
 */
export function validateCacheFingerprint(
  filePath: string,
  expectedChecksum: string,
): boolean {
  const actual = fileFingerprint(filePath);
  return actual === expectedChecksum;
}