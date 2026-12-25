#!/usr/bin/env node
/**
 * Zero-dependency IndexNow URL submission script (Node.js >= 18).
 *
 * Reads URLs from `dist/sitemap.xml`, automatically derives the host and
 * `keyLocation` for both GitHub Pages subpath (`*.github.io/<repo>/`) and
 * custom-domain (`cname`) deployments, and submits a batch JSON payload to
 * `https://api.indexnow.org/indexnow` (which syndicates to Bing -> ChatGPT Search,
 * Yandex, Seznam, Naver, and Yep).
 *
 * Usage:
 *   node scripts/indexnow.mjs --dry-run
 *   INDEXNOW_KEY=<your-hex-key> node scripts/indexnow.mjs
 *   node scripts/indexnow.mjs --sitemap=dist/sitemap.xml --key=<key>
 *   node scripts/indexnow.mjs --optional   # exit 0 gracefully if INDEXNOW_KEY is unset
 */

import { readFile, access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_ENDPOINT = 'https://api.indexnow.org/indexnow';
const DEFAULT_SITEMAP = path.join(ROOT_DIR, 'dist', 'sitemap.xml');
const DEFAULT_CONFIG = path.join(ROOT_DIR, 'config', 'site.config.json');
const MAX_BATCH_SIZE = 10000;
const KEY_PATTERN = /^[a-zA-Z0-9-]{8,128}$/;

function printHelp() {
  console.log(`
IndexNow Submission Tool (Zero-Dependency Node.js >= 18)

Usage:
  node scripts/indexnow.mjs [options]

Options:
  --dry-run                Print JSON payload without making any HTTP request
  --sitemap=<path>         Path to sitemap.xml (default: dist/sitemap.xml)
  --key=<key>              IndexNow API key (overrides INDEXNOW_KEY env var)
  --key-location=<url>     Explicit key file URL (auto-derived if omitted)
  --endpoint=<url>         IndexNow API endpoint (default: ${DEFAULT_ENDPOINT})
  --max-urls=<number>      Max URLs per POST batch, 1..10000 (default: 10000)
  --optional               Exit 0 with notice if INDEXNOW_KEY is not configured
  --verify-key-file        Verify dist/<key>.txt exists locally before submitting
  -h, --help               Show this help message

Environment Variables:
  INDEXNOW_KEY             8-128 alphanumeric/dash IndexNow verification key
`.trim());
}

export function parseArgs(argv) {
  const opts = {
    dryRun: false,
    optional: false,
    verifyKeyFile: false,
    help: false,
    sitemapPath: DEFAULT_SITEMAP,
    key: '',
    keyLocation: '',
    endpoint: DEFAULT_ENDPOINT,
    maxUrls: MAX_BATCH_SIZE,
  };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--optional') {
      opts.optional = true;
    } else if (arg === '--verify-key-file') {
      opts.verifyKeyFile = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg.startsWith('--sitemap=')) {
      const val = arg.slice('--sitemap='.length).trim();
      opts.sitemapPath = path.isAbsolute(val) ? val : path.resolve(ROOT_DIR, val);
    } else if (arg.startsWith('--key=')) {
      opts.key = arg.slice('--key='.length).trim();
    } else if (arg.startsWith('--key-location=')) {
      opts.keyLocation = arg.slice('--key-location='.length).trim();
    } else if (arg.startsWith('--endpoint=')) {
      opts.endpoint = arg.slice('--endpoint='.length).trim();
    } else if (arg.startsWith('--max-urls=')) {
      const parsed = Number.parseInt(arg.slice('--max-urls='.length).trim(), 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_BATCH_SIZE) {
        opts.maxUrls = parsed;
      } else {
        throw new Error(`Invalid --max-urls value: ${arg} (must be 1..${MAX_BATCH_SIZE})`);
      }
    } else {
      throw new Error(`Unknown CLI argument: ${arg}. Run with --help for usage.`);
    }
  }

  return opts;
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Extracts deduplicated absolute http(s) URLs from sitemap XML `<loc>` tags.
 */
export function extractUrlsFromSitemap(xmlContent) {
  const urls = [];
  const seen = new Set();
  const locRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;

  let match;
  while ((match = locRegex.exec(xmlContent)) !== null) {
    const raw = decodeXmlEntities(match[1].trim());
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const normalized = parsed.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        urls.push(normalized);
      }
    } catch {
      // Skip malformed URL entries safely
    }
  }

  return urls;
}

/**
 * Derives the common site base URL (preserving subpath in GitHub Pages project mode,
 * e.g. `https://<org>.github.io/<repo>` vs `https://standards.brand.com`).
 */
export function deriveCommonBaseUrl(urls) {
  if (!urls.length) {
    throw new Error('Cannot derive base URL from an empty URL list.');
  }

  const parsedUrls = urls.map((u) => new URL(u));
  const origin = parsedUrls[0].origin;

  const dirSegmentsList = parsedUrls.map((u) => {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length > 0 && /\.[a-z0-9]{2,6}$/i.test(parts[parts.length - 1])) {
      parts.pop();
    }
    return parts;
  });

  let commonSegments = [...dirSegmentsList[0]];
  for (let i = 1; i < dirSegmentsList.length; i += 1) {
    const next = dirSegmentsList[i];
    let k = 0;
    while (k < commonSegments.length && k < next.length && commonSegments[k] === next[k]) {
      k += 1;
    }
    commonSegments = commonSegments.slice(0, k);
    if (commonSegments.length === 0) break;
  }

  const prefix = commonSegments.length > 0 ? `/${commonSegments.join('/')}` : '';
  return `${origin}${prefix}`;
}

async function readKeyFromConfig() {
  try {
    const raw = await readFile(DEFAULT_CONFIG, 'utf8');
    const cfg = JSON.parse(raw);
    const candidate =
      cfg.indexNowKey ||
      cfg.indexnowKey ||
      cfg.seo?.indexNowKey ||
      cfg.indexing?.indexNowKey ||
      '';
    return typeof candidate === 'string' ? candidate.trim() : '';
  } catch {
    return '';
  }
}

async function readSiteUrlFromManifest(distDir) {
  try {
    const manifestPath = path.join(distDir, 'api', 'site-manifest.json');
    const raw = await readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);
    const candidate = manifest.deployment?.siteUrl || manifest.siteUrl || '';
    if (typeof candidate !== 'string' || !candidate.trim()) return '';
    const parsed = new URL(candidate.trim());
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function buildIndexNowPayload({ urls, key, keyLocation, manifestSiteUrl = '' }) {
  if (!Array.isArray(urls) || urls.length === 0) {
    throw new Error('URL list is empty.');
  }

  const firstUrl = new URL(urls[0]);
  const host = firstUrl.host;

  const matchingUrls = [];
  const skippedUrls = [];
  for (const u of urls) {
    const parsed = new URL(u);
    if (parsed.host === host) {
      matchingUrls.push(u);
    } else {
      skippedUrls.push(u);
    }
  }

  let baseUrl = '';
  if (manifestSiteUrl) {
    try {
      const manifestParsed = new URL(manifestSiteUrl);
      if (manifestParsed.host === host) {
        baseUrl = manifestSiteUrl.replace(/\/+$/, '');
      }
    } catch {
      // Fall back to sitemap-derived prefix below
    }
  }
  if (!baseUrl) {
    baseUrl = deriveCommonBaseUrl(matchingUrls);
  }

  const resolvedKeyLocation = keyLocation || `${baseUrl}/${key}.txt`;

  return {
    payload: {
      host,
      key,
      keyLocation: resolvedKeyLocation,
      urlList: matchingUrls,
    },
    skippedUrls,
  };
}

async function verifyLocalKeyFile(distDir, key) {
  const keyFilePath = path.join(distDir, `${key}.txt`);
  try {
    await access(keyFilePath, fsConstants.R_OK);
    const content = (await readFile(keyFilePath, 'utf8')).trim();
    if (content !== key) {
      throw new Error(
        `Local IndexNow key file ${keyFilePath} exists, but its content does not match INDEXNOW_KEY.`
      );
    }
    return keyFilePath;
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(
        `Expected verification file not found at ${keyFilePath}. ` +
          `Ensure dist/${key}.txt is deployed publicly at keyLocation before submitting.`
      );
    }
    throw err;
  }
}

function explainIndexNowStatus(status, keyLocation) {
  switch (status) {
    case 200:
      return 'OK — URLs submitted and key verified immediately.';
    case 202:
      return 'Accepted — URLs received; search engines will verify keyLocation asynchronously.';
    case 400:
      return 'Bad Request — Invalid JSON payload format.';
    case 403:
      return `Forbidden — Key not valid or verification file missing/mismatched at ${keyLocation}.`;
    case 422:
      return 'Unprocessable Entity — One or more URLs do not belong to host or violate keyLocation scope.';
    case 429:
      return 'Too Many Requests — Rate limited by IndexNow endpoint; retry later.';
    default:
      return `Unexpected HTTP status ${status}.`;
  }
}

export async function submitBatch(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': 'template-geo-hub-indexnow/1.0',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  const bodyText = await response.text().catch(() => '');
  return {
    ok: response.status === 200 || response.status === 202,
    status: response.status,
    explanation: explainIndexNowStatus(response.status, payload.keyLocation),
    bodyText: bodyText.trim(),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  let sitemapXml;
  try {
    sitemapXml = await readFile(opts.sitemapPath, 'utf8');
  } catch (err) {
    console.error(`[indexnow] ERROR: Could not read sitemap at ${opts.sitemapPath}`);
    console.error(`[indexnow] Run "npm run build" first so dist/sitemap.xml exists. (${err.message})`);
    process.exitCode = 1;
    return;
  }

  const allUrls = extractUrlsFromSitemap(sitemapXml);
  if (allUrls.length === 0) {
    console.error(`[indexnow] ERROR: Zero valid HTTP(S) <loc> URLs found in ${opts.sitemapPath}`);
    process.exitCode = 1;
    return;
  }

  let resolvedKey = opts.key || (process.env.INDEXNOW_KEY || '').trim() || (await readKeyFromConfig());

  if (!resolvedKey) {
    if (opts.dryRun) {
      resolvedKey = 'DRY-RUN-PLACEHOLDER-KEY-00000000';
      console.log('[indexnow] Notice: INDEXNOW_KEY not set; using placeholder key for --dry-run preview.');
    } else if (opts.optional) {
      console.log(
        '[indexnow] SKIPPED: INDEXNOW_KEY is not configured. ' +
          'Add repository secret INDEXNOW_KEY in GitHub Settings -> Secrets and variables -> Actions to enable automatic Bing/ChatGPT Search pings.'
      );
      return;
    } else {
      console.error('[indexnow] ERROR: INDEXNOW_KEY environment variable (or --key=<value>) is required.');
      console.error('[indexnow] Tip: run with "--dry-run" to inspect the payload without a live key.');
      process.exitCode = 1;
      return;
    }
  }

  if (!opts.dryRun && !KEY_PATTERN.test(resolvedKey)) {
    console.error(
      '[indexnow] ERROR: Invalid INDEXNOW_KEY format. IndexNow keys must be 8-128 characters using only [a-zA-Z0-9-].'
    );
    process.exitCode = 1;
    return;
  }

  const distDir = path.dirname(opts.sitemapPath);
  if (opts.verifyKeyFile && !opts.dryRun) {
    const verifiedPath = await verifyLocalKeyFile(distDir, resolvedKey);
    console.log(`[indexnow] Verified local key file: ${verifiedPath}`);
  }

  const manifestSiteUrl = await readSiteUrlFromManifest(distDir);
  const { payload: fullPayload, skippedUrls } = buildIndexNowPayload({
    urls: allUrls,
    key: resolvedKey,
    keyLocation: opts.keyLocation,
    manifestSiteUrl,
  });

  if (skippedUrls.length > 0) {
    console.warn(
      `[indexnow] WARNING: Skipped ${skippedUrls.length} URL(s) whose host did not match "${fullPayload.host}".`
    );
  }

  // Split into IndexNow-compliant batches (<= 10,000 URLs each)
  const batches = [];
  for (let i = 0; i < fullPayload.urlList.length; i += opts.maxUrls) {
    batches.push({
      ...fullPayload,
      urlList: fullPayload.urlList.slice(i, i + opts.maxUrls),
    });
  }

  if (opts.dryRun) {
    console.log(`[indexnow] [DRY-RUN] Endpoint : POST ${opts.endpoint}`);
    console.log(`[indexnow] [DRY-RUN] Host     : ${fullPayload.host}`);
    console.log(`[indexnow] [DRY-RUN] KeyLoc   : ${fullPayload.keyLocation}`);
    console.log(`[indexnow] [DRY-RUN] URLs     : ${fullPayload.urlList.length} (${batches.length} batch(es))`);
    console.log('[indexnow] [DRY-RUN] Payload Preview:');
    console.log(JSON.stringify(batches.length === 1 ? batches[0] : batches, null, 2));
    console.log('[indexnow] [DRY-RUN] Complete — no network request sent.');
    return;
  }

  console.log(
    `[indexnow] Submitting ${fullPayload.urlList.length} URL(s) for host "${fullPayload.host}" ` +
      `to ${opts.endpoint} (${batches.length} batch(es))...`
  );

  let failed = false;
  for (let idx = 0; idx < batches.length; idx += 1) {
    const batch = batches[idx];
    try {
      const result = await submitBatch(opts.endpoint, batch);
      const prefix = `[indexnow] Batch ${idx + 1}/${batches.length} (${batch.urlList.length} URLs)`;
      console.log(`${prefix}: HTTP ${result.status} — ${result.explanation}`);
      if (result.bodyText) {
        console.log(`${prefix} response: ${result.bodyText}`);
      }
      if (!result.ok) {
        failed = true;
      }
    } catch (err) {
      console.error(`[indexnow] Batch ${idx + 1}/${batches.length} network error: ${err.message}`);
      failed = true;
    }
  }

  if (failed) {
    process.exitCode = 1;
  } else {
    console.log('[indexnow] SUCCESS: IndexNow ping completed.');
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  main().catch((err) => {
    console.error(`[indexnow] FATAL: ${err.message}`);
    process.exitCode = 1;
  });
}
