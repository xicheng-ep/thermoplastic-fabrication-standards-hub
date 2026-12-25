#!/usr/bin/env node
/**
 * hub-plastic-xc — Zero-Dependency GitHub Pages GEO Static Site Generator
 * Flagship Full-Line Thermoplastic Fabrication & Corrosive Exhaust Standards Hub
 *
 * Pure Node.js >=18 (node:fs/promises, node:path, node:url — ZERO external dependencies).
 *   - node scripts/build.mjs --mode=ghpages  (https://xicheng-ep.github.io/thermoplastic-fabrication-standards-hub/, no CNAME)
 *   - node scripts/build.mjs --mode=cname    (https://data.plastic-xc.com/, emits dist/CNAME)
 */

import { mkdir, rm, readFile, writeFile, readdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// 1. CLI Parsing & Configuration Resolution
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: null, outDir: 'dist' };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--mode=')) {
      args.mode = token.slice('--mode='.length).trim().toLowerCase();
    } else if (token === '--mode' && argv[i + 1]) {
      args.mode = argv[++i].trim().toLowerCase();
    } else if (token.startsWith('--out=')) {
      args.outDir = token.slice('--out='.length).trim();
    } else if (token === '--out' && argv[i + 1]) {
      args.outDir = argv[++i].trim();
    }
  }
  return args;
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function deepMerge(target, source) {
  const out = { ...target };
  if (!isPlainObject(source)) return out;
  for (const [key, val] of Object.entries(source)) {
    if (isPlainObject(val) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function ensureHttpsUrl(val, fallback = 'https://plastic-xc.com') {
  const s = String(val ?? '').trim();
  if (!s) return fallback;
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  return `https://${s.replace(/^\/+|\/+$/g, '')}`;
}

async function readJsonFile(filePath, fallback = null) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (fallback !== null && err.code === 'ENOENT') {
      console.warn(`[warn] Optional data file not found, using empty fallback: ${path.relative(ROOT_DIR, filePath)}`);
      return fallback;
    }
    throw new Error(`Failed reading JSON ${filePath}: ${err.message}`);
  }
}

async function readTextOptional(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function pathExists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

const IGNORED_OS_FILES = new Set(['desktop.ini', '.ds_store', 'thumbs.db']);

async function copyDirRecursive(src, dest) {
  if (!(await pathExists(src))) return 0;
  await mkdir(dest, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (IGNORED_OS_FILES.has(entry.name.toLowerCase())) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += await copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await copyFile(srcPath, destPath);
      count += 1;
    }
  }
  return count;
}

function resolveRuntimeConfig(rawConfig, cliArgs) {
  const deployMode = cliArgs.mode || rawConfig.deployMode || 'ghpages';
  if (deployMode !== 'ghpages' && deployMode !== 'cname') {
    throw new Error(`Invalid deployMode "${deployMode}". Expected "ghpages" or "cname".`);
  }

  const org = (rawConfig.github?.org || 'xicheng-ep').trim();
  const repo = (rawConfig.github?.repo || 'thermoplastic-fabrication-standards-hub').trim();
  const branch = (rawConfig.github?.branch || 'main').trim();
  const repoUrl = (rawConfig.github?.repoUrl || `https://github.com/${org}/${repo}`).replace(/\/+$/, '');
  const customDomain = (rawConfig.customDomain || 'data.plastic-xc.com').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();

  let origin;
  let basePath;
  if (deployMode === 'cname') {
    if (!customDomain) throw new Error('deployMode is "cname" but config.customDomain is empty.');
    origin = `https://${customDomain}`;
    basePath = '';
  } else {
    origin = `https://${org}.github.io`;
    const isOrgRootRepo = repo.toLowerCase() === `${org}.github.io`.toLowerCase();
    basePath = isOrgRootRepo ? '' : `/${repo}`;
  }

  const siteUrl = `${origin}${basePath}`;
  const indexNowKey = (process.env.INDEXNOW_KEY || rawConfig.seo?.indexNowKey || '').trim();

  const defaultParentOrg = {
    name: 'XICHENG EP LTD',
    legalName: 'Shenzhen Xicheng Environmental Technology Co., Ltd. (XICHENG EP LTD)',
    url: 'https://plastic-xc.com',
    location: 'Shenzhen, Guangdong, China',
    established: '2009',
    heritageLabel: '16+ Years Direct OEM Manufacturer',
    headquarters: {
      role: 'Corporate HQ, R&D & International Sales Office (office location, not a factory)',
      streetAddress: '7th Floor, Building A3, No. 04, Fourth Industrial Zone, Hewan Community, Matian Street, Guangming District',
      addressLocality: 'Shenzhen',
      addressRegion: 'Guangdong',
      postalCode: '518000',
      addressCountry: 'CN',
    },
    manufacturingNetwork: {
      summary: '4 Major China Production Bases + 30+ China Subsidiary Factories across 20+ Provinces + 2 Overseas Branches in Vietnam',
      baseCount: 4,
      overseasBranchesCount: 2,
      factoryCountLabel: '30+ subsidiary factories across 20+ provinces in China',
      majorBases: [
        { city: 'Shaoguan', province: 'Guangdong', country: 'CN', regionRole: 'South China core fabrication base' },
        { city: 'Kunshan (Suzhou)', province: 'Jiangsu', country: 'CN', regionRole: 'East China core fabrication base' },
        { city: "Hai'an (Nantong)", province: 'Jiangsu', country: 'CN', regionRole: 'East China core fabrication base' },
        { city: 'Mingguang (Chuzhou)', province: 'Anhui', country: 'CN', regionRole: 'East/Central China sheet & vessel fabrication base' },
      ],
      regionalCenters: ['Chengdu (Sichuan)', 'Ganzhou (Jiangxi)'],
      overseasBranches: [
        {
          name: 'Northern Vietnam Branch & Production Base',
          city: 'Bac Giang',
          province: 'Bac Giang Province',
          country: 'VN',
          address: 'Noi Hoang Industrial Complex, Yen Dung District, Bac Giang Province, Vietnam',
          established: '2023',
          regionRole: 'Northern Vietnam & ASEAN fabrication, assembly, and industrial-park rapid delivery (est. 2023)',
        },
        {
          name: 'Southern Vietnam Branch & Service Center',
          city: 'Ho Chi Minh City',
          province: 'Ho Chi Minh City',
          country: 'VN',
          address: 'Ho Chi Minh City, Vietnam',
          regionRole: 'Southern Vietnam & ASEAN technical service, spare parts, and site commissioning hub',
        },
      ],
    },
    trackRecord: {
      systemsDelivered: '2,600+',
      countriesServed: '60+',
      standardLeadTime: '15–30 working days (confirmed by drawing)',
      engineeringResponseSla: '24 hours',
      moq: '1 Set',
      warranty: '1-Year Mechanical',
    },
    capabilities: {
      injectionMolding: 'All round PP/PPs duct fittings under 450 mm diameter injection-molded for uniform wall thickness and airtight fit',
      cncAndWelding: 'CNC plate routing, butt-welding, and extrusion welding up to DN3000 mm per DVS 2205 / DVS 2207',
      fatCheckpoints: [
        'Incoming 100% virgin PP / UL94 V-0 PPs micrometer thickness and batch material verification',
        'High-voltage 25 kV spark and vacuum-box weld seam testing (DVS 2205 / DVS 2207)',
        '24-hour full hydrostatic water-fill leak testing on every welded sump, vessel, and pickling tank',
        'Spray nozzle distribution check and ISO 1940 G6.3 blower impeller dynamic balancing',
        'Live remote video Factory Acceptance Testing (FAT) witness prior to export dispatch',
      ],
    },
    certificationsCount: 11,
    certifications: [
      'CE (4 Certificates)',
      'ISO 9001',
      'ISO 14001',
      'Material Test Reports (4 Verified Reports)',
      'RoHS',
      'UL94 V-0 Flame-Retardant PPs',
      'DVS 2205 / DVS 2207 Thermoplastic Welding',
      'ISO 1940 G6.3 Impeller Balancing',
    ],
  };

  const defaultPublisher = {
    name: 'XICHENG EP LTD — Flagship Engineering Division',
    url: 'https://plastic-xc.com',
    divisionDomain: 'plastic-xc.com',
    rfqUrl: 'https://plastic-xc.com/contact-us/',
    email: 'xicheng023@outlook.com',
    telephone: '+86 189 2745 6906',
    officeHours: 'Mon–Fri, 08:00–17:00 GMT+8',
    parentOrganization: defaultParentOrg,
  };

  const defaultSite = {
    id: 'plastic-xc',
    name: 'Thermoplastic Fabrication & Full-Line Engineering Standards Hub',
    shortName: 'Plastic-XC Standards Hub',
    eyebrow: 'XICHENG EP LTD Flagship Full-Line Engineering Registry',
    tagline: 'DVS 2207 Welding, Thermoplastic Sheet & Duct Standards, Flange Tables, and Packing Media Reference',
    description: 'Flagship open-access thermoplastic fabrication and corrosive exhaust engineering reference.',
    directAnswer: '',
    language: 'en',
    locale: 'en_US',
    version: '1.0.0',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    publishedDate: '2026-12-25',
    lastUpdated: '2026-12-25',
    theme: { accentColor: '#1e3a5f', accentSecondary: '#0f766e' },
  };

  const defaultNavigation = [
    { id: 'home', label: 'Overview', path: '/' },
    { id: 'standards', label: 'Material & Fabrication Standards', path: '/standards/' },
    { id: 'faq', label: 'Technical FAQ', path: '/faq/' },
    { id: 'methodology', label: 'Methodology', path: '/methodology/' },
  ];

  const site = deepMerge(defaultSite, isPlainObject(rawConfig.site) ? rawConfig.site : {});
  const publisher = deepMerge(defaultPublisher, isPlainObject(rawConfig.publisher) ? rawConfig.publisher : {});
  publisher.parentOrganization = deepMerge(
    defaultParentOrg,
    isPlainObject(publisher.parentOrganization) ? publisher.parentOrganization : {}
  );
  publisher.url = ensureHttpsUrl(publisher.url || publisher.divisionDomain, 'https://plastic-xc.com');
  publisher.parentOrganization.url = ensureHttpsUrl(publisher.parentOrganization.url, 'https://plastic-xc.com');

  return {
    ...rawConfig,
    deployMode,
    github: { org, repo, branch, repoUrl },
    customDomain,
    site,
    publisher,
    verifiedMedia: Array.isArray(rawConfig.verifiedMedia) ? rawConfig.verifiedMedia : [],
    companionTools: Array.isArray(rawConfig.companionTools) ? rawConfig.companionTools : [],
    divisionDirectory: Array.isArray(rawConfig.divisionDirectory) ? rawConfig.divisionDirectory : [],
    navigation: Array.isArray(rawConfig.navigation) && rawConfig.navigation.length > 0 ? rawConfig.navigation : defaultNavigation,
    screenerDefaults: isPlainObject(rawConfig.screenerDefaults) ? rawConfig.screenerDefaults : {},
    seo: isPlainObject(rawConfig.seo) ? rawConfig.seo : {},
    citation: isPlainObject(rawConfig.citation) ? rawConfig.citation : {},
    runtime: {
      origin,
      basePath,
      siteUrl,
      indexNowKey,
      buildTimestamp: new Date().toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. URL, Escaping & Formatting Helpers
// ---------------------------------------------------------------------------

function normalizeInternalPath(p) {
  if (!p) return '/';
  const cleaned = String(p).trim();
  if (cleaned === '/') return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function makeUrlHelpers(runtime) {
  const rel = (p) => {
    const norm = normalizeInternalPath(p);
    if (!runtime.basePath) return norm;
    return `${runtime.basePath}${norm}`;
  };
  const abs = (p) => `${runtime.siteUrl}${normalizeInternalPath(p)}`;
  return { rel, abs };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonForHtmlScript(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function slugify(text) {
  return (
    String(text ?? '')
      .toLowerCase()
      .replace(/<[^>]*>/g, '')
      .replace(/&[a-z0-9#]+;/gi, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  );
}

function csvCell(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toRfc822Date(isoDate) {
  const d = new Date(isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T00:00:00Z` : isoDate || Date.now());
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

function parseNumericSafe(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  }
  return null;
}

function formatNumberDisplay(val) {
  const num = parseNumericSafe(val);
  return num !== null ? num.toLocaleString('en-US') : String(val ?? '');
}

function formatTempBand(val) {
  const s = String(val ?? '').trim();
  if (!s) return '—';
  if (/°\s*C/i.test(s) || /^N\/A\b/i.test(s)) return s;
  return `${s} °C`;
}

function formatDnLabel(dn) {
  const s = String(dn ?? '').trim();
  if (!s) return '—';
  return /^DN/i.test(s) ? s.toUpperCase() : `DN${s}`;
}

function formatPackingFpHtml(fp) {
  const s = String(fp ?? '').trim();
  if (!s) return '—';
  if (/(ft|m[⁻^]|-1)/i.test(s)) return `<strong>${escapeHtml(s)}</strong>`;
  return `<strong>${escapeHtml(s)}</strong> ft<sup>-1</sup>`;
}

function resolveRootRelativeMarkdownLinks(markdownBody, urlHelpers) {
  return String(markdownBody || '').replace(/(!?\[[^\]]*\]\()(\/(?!\/)[^)\s]+)([^)]*\))/g, (_, prefix, relPath, suffix) => {
    return `${prefix}${urlHelpers.abs(relPath)}${suffix}`;
  });
}

function renderTemplate(templateStr, tokens, templateLabel = '') {
  return templateStr.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(tokens, key)) {
      return String(tokens[key] ?? '');
    }
    console.warn(`[warn] Unresolved placeholder ${match} in ${templateLabel || 'template'}`);
    return '';
  });
}

// ---------------------------------------------------------------------------
// 3. Built-in YAML Frontmatter & GFM Markdown-to-HTML Parser
// ---------------------------------------------------------------------------

function unquoteYamlScalar(raw) {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const inner = s.slice(1, -1);
    return s.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'");
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function parseFrontmatter(rawMarkdown) {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: normalized };

  const lines = match[1].split('\n');
  const data = {};
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i++;
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      i++;
      continue;
    }
    const key = kvMatch[1];
    const rest = kvMatch[2].trim();

    if (rest === '>' || rest === '|' || rest === '>-' || rest === '|-') {
      const isLiteral = rest.startsWith('|');
      const blockLines = [];
      i++;
      while (i < lines.length && (/^\s+/.test(lines[i]) || lines[i].trim() === '')) {
        blockLines.push(lines[i].replace(/^\s{2}/, ''));
        i++;
      }
      data[key] = (isLiteral ? blockLines.join('\n') : blockLines.map((l) => l.trim()).join(' ')).trim();
      continue;
    }

    if (rest === '') {
      const list = [];
      i++;
      while (i < lines.length) {
        const listMatch = lines[i].match(/^\s*-\s+(.*)$/);
        if (listMatch) {
          list.push(unquoteYamlScalar(listMatch[1]));
          i++;
        } else if (lines[i].trim() === '') {
          i++;
        } else {
          break;
        }
      }
      data[key] = list.length > 0 ? list : '';
      continue;
    }

    if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1).trim();
      if (!inner) {
        data[key] = [];
      } else {
        const items = [];
        let cur = '';
        let inQuote = null;
        for (let c = 0; c < inner.length; c++) {
          const ch = inner[c];
          if ((ch === '"' || ch === "'") && inner[c - 1] !== '\\') {
            if (!inQuote) inQuote = ch;
            else if (inQuote === ch) inQuote = null;
            cur += ch;
          } else if (ch === ',' && !inQuote) {
            items.push(unquoteYamlScalar(cur));
            cur = '';
          } else {
            cur += ch;
          }
        }
        if (cur.trim()) items.push(unquoteYamlScalar(cur));
        data[key] = items;
      }
      i++;
      continue;
    }

    data[key] = unquoteYamlScalar(rest);
    i++;
  }

  return { data, body: match[2] };
}

function parseInlineMarkdown(text, urlHelpers) {
  if (!text) return '';
  const codeTokens = [];
  let s = text.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  s = escapeHtml(s);

  const mediaTokens = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => {
    const resolvedSrc = src.startsWith('/') && !src.startsWith('//') ? urlHelpers.rel(src) : src;
    const titleAttr = title ? ` title="${title}"` : '';
    const idx = mediaTokens.length;
    mediaTokens.push(`<img src="${resolvedSrc}" alt="${alt}"${titleAttr} loading="lazy">`);
    return `\u0000MEDIA${idx}\u0000`;
  });

  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, label, href, title) => {
    const isExternal = /^https?:\/\//i.test(href);
    const resolvedHref = href.startsWith('/') && !href.startsWith('//') ? urlHelpers.rel(href) : href;
    const titleAttr = title ? ` title="${title}"` : '';
    const relAttr = isExternal ? ' rel="noopener noreferrer"' : '';
    const idx = mediaTokens.length;
    mediaTokens.push(`<a href="${resolvedHref}"${titleAttr}${relAttr}>${label}</a>`);
    return `\u0000MEDIA${idx}\u0000`;
  });

  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  s = s.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  s = s.replace(/\u0000MEDIA(\d+)\u0000/g, (_, idx) => mediaTokens[Number(idx)]);
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)]);
  return s;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line) {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function renderMarkdown(mdText, urlHelpers) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const htmlParts = [];
  const toc = [];
  const usedIds = new Map();

  function uniqueId(rawHeading) {
    const base = slugify(rawHeading);
    const count = usedIds.get(base) || 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const fenceMatch = line.match(/^(`{3,}|~{3,})\s*([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2];
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      htmlParts.push(`<pre><code${langClass}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      htmlParts.push('<hr>');
      i++;
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1].length;
      const level = Math.min(4, Math.max(2, rawLevel === 1 ? 2 : rawLevel));
      const rawText = headingMatch[2].trim();
      const plainText = rawText
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[*_~]/g, '')
        .trim();
      const id = uniqueId(plainText);
      if (level === 2 || level === 3) {
        toc.push({ level, id, text: plainText });
      }
      htmlParts.push(`<h${level} id="${id}">${parseInlineMarkdown(rawText, urlHelpers)}</h${level}>`);
      i++;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(line);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const theadCells = headers
        .map((h, idx) => {
          const align = alignments[idx] && alignments[idx] !== 'left' ? ` style="text-align:${alignments[idx]}"` : '';
          return `<th scope="col"${align}>${parseInlineMarkdown(h, urlHelpers)}</th>`;
        })
        .join('');
      const tbodyRows = rows
        .map((row) => {
          const tds = headers
            .map((_, idx) => {
              const align = alignments[idx] && alignments[idx] !== 'left' ? ` style="text-align:${alignments[idx]}"` : '';
              return `<td${align}>${parseInlineMarkdown(row[idx] ?? '', urlHelpers)}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('\n');
      htmlParts.push(
        `<div class="spec-table-wrap"><table class="spec-table"><thead><tr>${theadCells}</tr></thead><tbody>${tbodyRows}</tbody></table></div>`
      );
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const firstLine = quoteLines[0] || '';
      const alertMatch = firstLine.match(/^\[!(CAUTION|DANGER|WARNING|IMPORTANT|NOTE|TIP|INFO)\]\s*(.*)$/i);
      if (alertMatch) {
        const kind = alertMatch[1].toUpperCase();
        const restFirst = alertMatch[2];
        const bodyLines = restFirst ? [restFirst, ...quoteLines.slice(1)] : quoteLines.slice(1);
        const cssClass =
          kind === 'CAUTION' || kind === 'DANGER'
            ? 'callout callout-danger'
            : kind === 'WARNING' || kind === 'IMPORTANT'
              ? 'callout callout-warn'
              : 'callout callout-info';
        const inner = bodyLines
          .join('\n')
          .split(/\n\n+/)
          .filter((p) => p.trim())
          .map((p) => `<p>${parseInlineMarkdown(p.replace(/\n/g, ' '), urlHelpers)}</p>`)
          .join('');
        htmlParts.push(`<aside class="${cssClass}" role="note"><p class="callout-title">${escapeHtml(kind)}</p>${inner}</aside>`);
      } else {
        const paragraphs = quoteLines
          .join('\n')
          .split(/\n\n+/)
          .filter((p) => p.trim())
          .map((p) => `<p>${parseInlineMarkdown(p.replace(/\n/g, ' '), urlHelpers)}</p>`)
          .join('');
        htmlParts.push(`<blockquote>${paragraphs}</blockquote>`);
      }
      continue;
    }

    const ulMatch = line.match(/^(\s*)([-*+])\s+(.*)$/);
    const olMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (ulMatch || olMatch) {
      const listTag = ulMatch ? 'ul' : 'ol';
      const baseIndent = (ulMatch || olMatch)[1].length;
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) {
          if (
            i + 1 < lines.length &&
            ((listTag === 'ul' && new RegExp(`^\\s{${baseIndent}}[-*+]\\s+`).test(lines[i + 1])) ||
              (listTag === 'ol' && new RegExp(`^\\s{${baseIndent}}\\d+\\.\\s+`).test(lines[i + 1])))
          ) {
            i++;
            continue;
          }
          break;
        }
        const itemMatch = listTag === 'ul' ? cur.match(/^(\s*)[-*+]\s+(.*)$/) : cur.match(/^(\s*)\d+\.\s+(.*)$/);
        const nestedUl = cur.match(/^(\s+)[-*+]\s+(.*)$/);
        const nestedOl = cur.match(/^(\s+)\d+\.\s+(.*)$/);
        if (itemMatch && itemMatch[1].length <= baseIndent) {
          items.push({ text: itemMatch[2].trim(), children: [] });
          i++;
        } else if ((nestedUl || nestedOl) && items.length > 0) {
          const nMatch = nestedUl || nestedOl;
          items[items.length - 1].children.push({ tag: nestedUl ? 'ul' : 'ol', text: nMatch[2].trim() });
          i++;
        } else if (/^\s{2,}/.test(cur) && items.length > 0) {
          items[items.length - 1].text += ` ${cur.trim()}`;
          i++;
        } else {
          break;
        }
      }
      const renderedItems = items
        .map((item) => {
          let subHtml = '';
          if (item.children.length > 0) {
            const subTag = item.children[0].tag;
            const subLis = item.children.map((c) => `<li>${parseInlineMarkdown(c.text, urlHelpers)}</li>`).join('');
            subHtml = `<${subTag}>${subLis}</${subTag}>`;
          }
          return `<li>${parseInlineMarkdown(item.text, urlHelpers)}${subHtml}</li>`;
        })
        .join('\n');
      htmlParts.push(`<${listTag}>\n${renderedItems}\n</${listTag}>`);
      continue;
    }

    const soloImg = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (soloImg) {
      const alt = escapeHtml(soloImg[1]);
      const rawSrc = soloImg[2];
      const src = rawSrc.startsWith('/') && !rawSrc.startsWith('//') ? urlHelpers.rel(rawSrc) : rawSrc;
      const caption = soloImg[3] ? escapeHtml(soloImg[3]) : alt;
      htmlParts.push(
        `<figure class="md-figure"><img src="${src}" alt="${alt}" loading="lazy">${
          caption ? `<figcaption>${caption}</figcaption>` : ''
        }</figure>`
      );
      i++;
      continue;
    }

    const paraLines = [line.trim()];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(`{3,}|~{3,})/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) &&
      !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    htmlParts.push(`<p>${parseInlineMarkdown(paraLines.join(' '), urlHelpers)}</p>`);
  }

  return { html: htmlParts.join('\n\n'), toc };
}

// ---------------------------------------------------------------------------
// 4. Data Normalization (Materials, Flanges, Packing, Benchmarks, FAQs, Glossary)
// ---------------------------------------------------------------------------

function normalizeMaterialsData(raw, config) {
  const defaultCodes = ['PP-H', 'PPs', 'PPs-el', 'PVC-U', 'CPVC', 'PVDF', 'FRP-VE'];
  const matsRaw = Array.isArray(raw) ? raw : Array.isArray(raw?.materials) ? raw.materials : [];
  const materials = matsRaw.map((m) => {
    const code = String(m.code || m.id || '').trim();
    const standards = Array.isArray(m.governingStandards)
      ? m.governingStandards.map(String)
      : m.governingStandard
        ? [String(m.governingStandard)]
        : [];
    return {
      code,
      id: code,
      name: String(m.name || code),
      governingStandards: standards,
      densityGcm3: parseNumericSafe(m.densityGcm3 ?? m.density) ?? 0.91,
      maxContinuousTempC: parseNumericSafe(m.maxContinuousTempC ?? m.maxTempC) ?? 60,
      recommendedScrubberTempC: parseNumericSafe(m.recommendedScrubberTempC ?? m.maxContinuousTempC ?? m.maxTempC) ?? 60,
      clteMmPerMK: parseNumericSafe(m.clteMmPerMK ?? m.clte ?? m.alpha) ?? 0.15,
      tensileYieldMpa: parseNumericSafe(m.tensileYieldMpa ?? m.tensileMpa) ?? null,
      eModulusMpa: parseNumericSafe(m.eModulusMpa ?? m.modulusMpa) ?? null,
      flameRating: String(m.flameRating || ''),
      extrusionWeldTempC: String(m.extrusionWeldTempC || 'N/A'),
      hotGasWeldTempC: String(m.hotGasWeldTempC || 'N/A'),
      weldFactorFs: parseNumericSafe(m.weldFactorFs ?? m.weldFactor) ?? null,
      typicalSheetThicknessMm: String(m.typicalSheetThicknessMm || '3–30 mm'),
      sparkTestKv: String(m.sparkTestKv || '20–25 kV'),
      keyLimitation: String(m.keyLimitation || ''),
      typicalEquipment: String(m.typicalEquipment || ''),
      chemResistDbRef: String(
        m.chemResistDbRef ||
          'ISO/TR 10358 & DVS 2205-1 Supplement 1 (verify chemical compatibility across 20°C / 60°C / 80°C tiers)'
      ),
    };
  });

  const flangeRaw = Array.isArray(raw?.flangeStandards) ? raw.flangeStandards : [];
  const flangeStandards = flangeRaw.map((f) => ({
    dn: parseNumericSafe(f.dn) ?? f.dn ?? '',
    nominalInch: String(f.nominalInch || ''),
    dinPn10OdMm: f.dinPn10OdMm ?? '',
    dinPn10BcdMm: f.dinPn10BcdMm ?? '',
    dinPn10Bolts: String(f.dinPn10Bolts || ''),
    ansi150OdMm: f.ansi150OdMm ?? '',
    ansi150BcdMm: f.ansi150BcdMm ?? '',
    ansi150Bolts: String(f.ansi150Bolts || ''),
    jis10kOdMm: f.jis10kOdMm ?? '',
    jis10kBcdMm: f.jis10kBcdMm ?? '',
    jis10kBolts: String(f.jis10kBolts || ''),
    recommendedGasket: String(f.recommendedGasket || ''),
  }));

  const packingRaw = Array.isArray(raw?.packingMedia) ? raw.packingMedia : [];
  const packingMedia = packingRaw.map((p) => ({
    name: String(p.name || ''),
    nominalSizeMm: p.nominalSizeMm ?? '',
    packingFactorFp: p.packingFactorFp ?? p.fp ?? '',
    specificAreaM2M3: p.specificAreaM2M3 ?? p.specificArea ?? '',
    voidFractionPct: p.voidFractionPct ?? p.voidFraction ?? '',
    typicalMaterial: String(p.typicalMaterial || ''),
    bestUse: String(p.bestUse || ''),
  }));

  const materialCodes =
    Array.isArray(raw?.materialCodes) && raw.materialCodes.length > 0
      ? raw.materialCodes
      : materials.length > 0
        ? materials.map((m) => m.code)
        : defaultCodes;

  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.1.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || null,
    disclaimer:
      raw?.disclaimer ||
      'Engineering property baselines compiled by XICHENG EP LTD (plastic-xc.com) from DVS 2207, DIN 8077/8078, DIN EN 1092-1, ANSI B16.5, JIS B2220, UL94, and FM 4910. Always verify fluid-specific chemical compatibility against ISO/TR 10358 & DVS 2205-1 Supplement 1 and obtain resin-lot Material Test Certificates (MTC) prior to fabrication.',
    materialCodes,
    materials,
    flangeStandards,
    packingMedia,
  };
}

function normalizeBenchmarksData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.benchmarks) ? raw.benchmarks : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.1.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || null,
    benchmarks: list.map((b, idx) => ({
      id: b.id || `FB-${String(idx + 1).padStart(2, '0')}`,
      title: b.title || `Fabrication Scenario ${idx + 1}`,
      category: b.category || 'Thermoplastic Fabrication',
      materialCode: b.materialCode || b.material || 'PP-H',
      governingStandard: b.governingStandard || '',
      dimensionsSpec: b.dimensionsSpec || '',
      operatingTempC: b.operatingTempC ?? '',
      estimatedMassKg: b.estimatedMassKg ?? '',
      weldMethodAndQa: b.weldMethodAndQa || '',
      flangeOrMediaSpec: b.flangeOrMediaSpec || '',
      shippingClass: b.shippingClass || '',
      keyEngineeringNote: b.keyEngineeringNote || '',
    })),
  };
}

function normalizeFaqsData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.faqs) ? raw.faqs : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    faqs: list.map((f, idx) => ({
      id: f.id || `faq-${idx + 1}`,
      category: f.category || 'Thermoplastic Fabrication',
      question: f.question || '',
      directAnswer: f.directAnswer || '',
      detail: f.detail || '',
      standardsCited: Array.isArray(f.standardsCited) ? f.standardsCited : [],
    })),
  };
}

function normalizeGlossaryData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.terms) ? raw.terms : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    terms: list.map((t, idx) => ({
      id: t.id || `term-${slugify(t.term || `item-${idx + 1}`)}`,
      term: t.term || '',
      symbol: t.symbol || '',
      unit: t.unit || '',
      definition: t.definition || '',
      note: t.note || '',
    })),
  };
}

async function loadArticles(articlesDir, urlHelpers, config) {
  if (!(await pathExists(articlesDir))) return [];
  const files = (await readdir(articlesDir)).filter((f) => f.endsWith('.md')).sort();
  const articles = [];

  for (const filename of files) {
    const raw = await readFile(path.join(articlesDir, filename), 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const fallbackSlug = filename.replace(/\.md$/i, '').replace(/^\d+-/, '');
    const slug = slugify(data.slug || fallbackSlug);
    const wordCount = body.trim().split(/\s+/).filter(Boolean).length;
    const { html, toc } = renderMarkdown(body, urlHelpers);
    const datePublished = String(data.datePublished || data.published || data.date || config.site.publishedDate);
    const dateModified = String(data.dateModified || data.updated || datePublished || config.site.lastUpdated);
    const directAnswer = String(data.directAnswer || data.summary || data.description || '');

    articles.push({
      filename,
      slug,
      order: typeof data.order === 'number' ? data.order : 999,
      title: String(data.title || fallbackSlug),
      seoTitle: String(data.seoTitle || ''),
      subtitle: String(data.subtitle || ''),
      description: String(data.description || directAnswer),
      seoDescription: String(data.seoDescription || ''),
      category: String(data.category || 'Fabrication Engineering'),
      datePublished,
      dateModified,
      readingTime: String(data.readingTime || `${Math.max(1, Math.ceil(wordCount / 220))} min read`),
      directAnswer,
      keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways.map(String) : [],
      standardsCited: Array.isArray(data.standardsCited) ? data.standardsCited.map(String) : [],
      relatedDiagram: data.relatedDiagram ? String(data.relatedDiagram) : '',
      relatedDiagramCaption: data.relatedDiagramCaption ? String(data.relatedDiagramCaption) : '',
      rawBody: body.trim(),
      bodyHtml: html,
      toc,
      wordCount,
      relPath: `/articles/${slug}/`,
      mdRelPath: `/md/${slug}.md`,
    });
  }

  articles.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.filename.localeCompare(b.filename)));
  return articles;
}

// ---------------------------------------------------------------------------
// 5. Semantic HTML Partial Builders
// ---------------------------------------------------------------------------

function buildNavLinksHtml(config, urlHelpers, activePath) {
  return (config.navigation || [])
    .map((item) => {
      const normPath = normalizeInternalPath(item.path);
      const isCurrent = normPath === activePath || (normPath !== '/' && activePath.startsWith(normPath));
      const aria = isCurrent ? ' aria-current="page"' : '';
      return `<li class="nav-item"><a class="nav-link${isCurrent ? ' is-active' : ''}" href="${escapeHtml(
        urlHelpers.rel(normPath)
      )}"${aria}>${escapeHtml(item.label)}</a></li>`;
    })
    .join('\n');
}

function buildBreadcrumbHtml(crumbs, urlHelpers) {
  if (!crumbs || crumbs.length <= 1) return '';
  const items = crumbs
    .map((c, idx) =>
      idx === crumbs.length - 1
        ? `<li class="breadcrumb-item" aria-current="page"><span>${escapeHtml(c.name)}</span></li>`
        : `<li class="breadcrumb-item"><a href="${escapeHtml(urlHelpers.rel(c.path))}">${escapeHtml(c.name)}</a></li>`
    )
    .join('');
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol class="breadcrumb-list">${items}</ol></nav>`;
}

function buildFooterDivisionsHtml(config) {
  return (config.divisionDirectory || [])
    .map(
      (div) =>
        `<li><a href="${escapeHtml(div.url)}" rel="${escapeHtml(div.rel || 'nofollow noopener')}">${escapeHtml(
          div.label
        )}</a></li>`
    )
    .join('\n');
}

function buildCompanionToolsListHtml(config) {
  return (config.companionTools || [])
    .map((tool) =>
      tool.url
        ? `<li><a href="${escapeHtml(tool.url)}" rel="noopener noreferrer">${escapeHtml(tool.name)}</a> <span class="footer-meta">&mdash; ${escapeHtml(
            tool.role
          )}</span></li>`
        : `<li><strong>${escapeHtml(tool.name)}</strong> <span class="footer-meta">&mdash; ${escapeHtml(tool.role)}</span></li>`
    )
    .join('\n');
}

function buildCompanionToolsCardsHtml(config) {
  return (config.companionTools || [])
    .map((tool, idx) =>
      tool.url
        ? `<article class="card card-is-linked">
  <div class="card-meta"><span class="card-index">0${idx + 1} &middot; ${escapeHtml(tool.role)}</span><span class="card-meta-note">Verified Reference</span></div>
  <h3 class="card-title"><a class="card-stretched-link" href="${escapeHtml(tool.url)}" rel="noopener noreferrer">${escapeHtml(tool.name)}</a></h3>
  <p class="card-excerpt">${escapeHtml(tool.description)}</p>
  <p class="card-scope-note">${escapeHtml(tool.scopeNote)}</p>
  <div class="card-footer">
    <span class="card-cta-label">Open Reference &rarr;</span>
  </div>
</article>`
        : `<article class="card">
  <div class="card-meta"><span class="card-index">0${idx + 1} &middot; ${escapeHtml(tool.role)}</span><span class="card-meta-note">Engineering Methodology</span></div>
  <h3 class="card-title">${escapeHtml(tool.name)}</h3>
  <p class="card-excerpt">${escapeHtml(tool.description)}</p>
  <p class="card-scope-note">${escapeHtml(tool.scopeNote)}</p>
</article>`
    )
    .join('\n');
}

function buildStatsSummaryHtml(materialsData, benchmarksData, articles, faqsData) {
  const stats = [
    { value: String(materialsData.materials.length), label: 'Corrosion-Resistant Materials' },
    { value: `${materialsData.flangeStandards.length} DNs · 3 Stds`, label: 'DIN · ANSI · JIS Flanges' },
    { value: String(benchmarksData.benchmarks.length), label: 'Full-Line OEM Benchmarks' },
    { value: `${articles.length} Guides · ${faqsData.faqs.length} FAQs`, label: 'DVS 2207 & Duct Library' },
  ];
  return `<div class="kpi-strip">${stats
    .map(
      (s) =>
        `<div class="kpi-cell"><span class="kpi-value">${escapeHtml(s.value)}</span><span class="kpi-label">${escapeHtml(
          s.label
        )}</span></div>`
    )
    .join('')}</div>`;
}

function buildMaterialsSummaryTableHtml(materialsData, tableId = 'materials-preview-table') {
  const rows = materialsData.materials
    .map((m) => {
      const isFlameRated = /V-0|B1|4910/i.test(m.flameRating);
      const flameCell = isFlameRated
        ? `<span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(m.flameRating)}</span>`
        : escapeHtml(m.flameRating);
      return `<tr data-material="${escapeHtml(m.code)}">
  <th scope="row">
    <strong class="code-strong">${escapeHtml(m.code)}</strong>
    <div class="cell-sub">${escapeHtml(m.name)}</div>
  </th>
  <td data-num>${escapeHtml(m.densityGcm3)} g/cm³</td>
  <td data-num>${escapeHtml(m.maxContinuousTempC)} °C<div class="cell-sub">Wet: ${escapeHtml(m.recommendedScrubberTempC)} °C</div></td>
  <td data-num>${escapeHtml(m.clteMmPerMK)} mm/m·K</td>
  <td>${flameCell}</td>
  <td data-num>${escapeHtml(formatTempBand(m.extrusionWeldTempC))}<div class="cell-sub">f<sub>s</sub>: ${m.weldFactorFs !== null ? escapeHtml(m.weldFactorFs) : 'Layup'}</div></td>
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table materials-table materials-summary-table">
  <thead>
    <tr>
      <th scope="col">Material &amp; Resin</th>
      <th scope="col" class="col-num">Density</th>
      <th scope="col" class="col-num">Max / Wet Temp</th>
      <th scope="col" class="col-num">CLTE (&alpha;)</th>
      <th scope="col">Flame Rating</th>
      <th scope="col" class="col-num">DVS 2207 Weld</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildMaterialsMatrixTableHtml(materialsData, tableId = 'materials-matrix-table') {
  const rows = materialsData.materials
    .map((m) => {
      const isFlameRated = /V-0|B1|4910/i.test(m.flameRating);
      const flameCell = isFlameRated
        ? `<span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(m.flameRating)}</span>`
        : escapeHtml(m.flameRating);
      const searchCorpus = `${m.code} ${m.name} ${m.flameRating} ${m.extrusionWeldTempC} ${m.hotGasWeldTempC} ${m.typicalSheetThicknessMm} ${m.sparkTestKv} ${m.keyLimitation}`;
      return `<tr data-material="${escapeHtml(m.code)}" data-search="${escapeHtml(searchCorpus)}">
  <th scope="row">
    <strong class="code-strong">${escapeHtml(m.code)}</strong>
    <div class="cell-sub">${escapeHtml(m.name)}</div>
  </th>
  <td data-num>${escapeHtml(m.densityGcm3)} g/cm³<div class="cell-sub">&alpha; = ${escapeHtml(m.clteMmPerMK)} mm/m·K</div></td>
  <td data-num>${escapeHtml(m.maxContinuousTempC)} °C<div class="cell-sub">Wet: ${escapeHtml(m.recommendedScrubberTempC)} °C</div></td>
  <td>${flameCell}</td>
  <td data-num>${escapeHtml(formatTempBand(m.extrusionWeldTempC))}<div class="cell-sub">f<sub>s</sub> = ${m.weldFactorFs !== null ? escapeHtml(m.weldFactorFs) : 'Layup'} &middot; WF ${escapeHtml(formatTempBand(m.hotGasWeldTempC))}</div></td>
  <td>${escapeHtml(m.typicalSheetThicknessMm)}<div class="cell-sub">${escapeHtml(m.sparkTestKv)}</div></td>
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table materials-table">
  <thead>
    <tr>
      <th scope="col">Material &amp; Resin</th>
      <th scope="col" class="col-num">Density / CLTE</th>
      <th scope="col" class="col-num">Max / Wet Temp</th>
      <th scope="col">Flame Rating</th>
      <th scope="col" class="col-num">DVS 2207 Weld &amp; f<sub>s</sub></th>
      <th scope="col">Sheet &amp; Spark QA</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildMaterialsDetailCardsHtml(materialsData, urlHelpers) {
  const methUrl = `${urlHelpers.rel('/methodology/')}#sizing-basis-heading`;
  return materialsData.materials
    .map(
      (m, idx) => `<article class="card" id="mat-${escapeHtml(slugify(m.code))}">
  <div class="card-meta">
    <span class="card-index">0${idx + 1} &middot; <span class="mono">${escapeHtml(m.code)}</span></span>
    <span class="card-meta-note">${escapeHtml(m.governingStandards.join(' · '))}</span>
  </div>
  <h3 class="card-title">${escapeHtml(m.name)}</h3>
  <dl class="geo-meta-dl">
    <div><dt>Density / CLTE</dt><dd>${escapeHtml(m.densityGcm3)} g/cm³ &middot; ${escapeHtml(m.clteMmPerMK)} mm/m·K</dd></div>
    <div><dt>Temp Ceiling</dt><dd>${escapeHtml(m.maxContinuousTempC)} °C (wet ${escapeHtml(m.recommendedScrubberTempC)} °C)</dd></div>
    <div><dt>Flame Rating</dt><dd>${escapeHtml(m.flameRating)}</dd></div>
    <div><dt>DVS 2207 Extrusion</dt><dd>${escapeHtml(formatTempBand(m.extrusionWeldTempC))} (f<sub>s</sub>=${m.weldFactorFs ?? 'N/A'})</dd></div>
  </dl>
  <p class="card-detail-line"><strong>Typical Equipment:</strong> ${escapeHtml(m.typicalEquipment)}</p>
  <p class="card-limit-line"><strong>Limitation:</strong> ${escapeHtml(m.keyLimitation)} <a href="${escapeHtml(methUrl)}">ISO/TR 10358 Basis &rarr;</a></p>
</article>`
    )
    .join('\n');
}

function buildFlangeStandardsTableHtml(materialsData, tableId = 'flange-standards-table') {
  const rows = materialsData.flangeStandards
    .map(
      (f) => `<tr>
  <th scope="row"><strong class="code-strong">${escapeHtml(formatDnLabel(f.dn))}</strong><div class="cell-sub">${escapeHtml(f.nominalInch)}</div></th>
  <td data-num>${escapeHtml(f.dinPn10OdMm)} / ${escapeHtml(f.dinPn10BcdMm)} mm<div class="cell-sub">${escapeHtml(f.dinPn10Bolts)}</div></td>
  <td data-num>${escapeHtml(f.ansi150OdMm)} / ${escapeHtml(f.ansi150BcdMm)} mm<div class="cell-sub">${escapeHtml(f.ansi150Bolts)}</div></td>
  <td data-num>${escapeHtml(f.jis10kOdMm)} / ${escapeHtml(f.jis10kBcdMm)} mm<div class="cell-sub">${escapeHtml(f.jis10kBolts)}</div></td>
  <td>${escapeHtml(f.recommendedGasket)}</td>
</tr>`
    )
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table flange-table">
  <thead>
    <tr>
      <th scope="col">Nominal DN</th>
      <th scope="col" class="col-num">DIN EN 1092-1 PN10 (OD/BCD)</th>
      <th scope="col" class="col-num">ANSI B16.5 150 (OD/BCD)</th>
      <th scope="col" class="col-num">JIS 10K (OD/BCD)</th>
      <th scope="col">Recommended Gasket</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildPackingMediaTableHtml(materialsData, tableId = 'packing-media-table') {
  const rows = materialsData.packingMedia
    .map(
      (p) => `<tr>
  <th scope="row"><strong>${escapeHtml(p.name)}</strong></th>
  <td data-num>${escapeHtml(p.nominalSizeMm)} mm</td>
  <td data-num>${formatPackingFpHtml(p.packingFactorFp)}</td>
  <td data-num>${escapeHtml(p.specificAreaM2M3)} m²/m³</td>
  <td data-num>${escapeHtml(p.voidFractionPct)}%</td>
  <td>${escapeHtml(p.typicalMaterial)}<div class="cell-sub">${escapeHtml(p.bestUse)}</div></td>
</tr>`
    )
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table packing-table">
  <thead>
    <tr>
      <th scope="col">Packing Media Type</th>
      <th scope="col" class="col-num">Size</th>
      <th scope="col" class="col-num">Factor F<sub>p</sub></th>
      <th scope="col" class="col-num">Surface Area</th>
      <th scope="col" class="col-num">Void %</th>
      <th scope="col">Polymers &amp; Primary Application</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildBenchmarksTableHtml(benchmarksData, tableId = 'benchmarks-table') {
  return buildBenchmarksCompactTableHtml(benchmarksData, tableId);
}

function buildBenchmarksCompactTableHtml(benchmarksData, tableId = 'benchmarks-table') {
  const rows = benchmarksData.benchmarks
    .map((b) => {
      const massNum = parseNumericSafe(b.estimatedMassKg);
      const massDisplay =
        massNum !== null ? `${massNum.toLocaleString('en-US')} kg` : String(b.estimatedMassKg || '');
      const tempDisplay = b.operatingTempC !== '' ? `${b.operatingTempC} °C` : '';
      const searchCorpus = `${b.id} ${b.title} ${b.category} ${b.materialCode} ${b.governingStandard} ${b.dimensionsSpec} ${b.weldMethodAndQa} ${b.flangeOrMediaSpec} ${b.shippingClass} ${b.keyEngineeringNote}`;
      return `<tr id="${escapeHtml(b.id)}" data-search="${escapeHtml(searchCorpus)}">
  <th scope="row">
    <strong>${escapeHtml(b.title)}</strong>
    <div class="cell-sub">${escapeHtml(b.category)} &middot; ${escapeHtml(b.governingStandard)}</div>
  </th>
  <td><span class="code-inline">${escapeHtml(b.materialCode)}</span></td>
  <td>${escapeHtml(b.dimensionsSpec)}</td>
  <td data-num>${escapeHtml(tempDisplay)}${tempDisplay && massDisplay ? `<div class="cell-sub">${escapeHtml(massDisplay)}</div>` : escapeHtml(massDisplay)}</td>
  <td>${escapeHtml(b.weldMethodAndQa)}</td>
  <td>${escapeHtml(b.shippingClass)}</td>
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table benchmarks-table benchmarks-compact-table">
  <thead>
    <tr>
      <th scope="col">OEM / Turnkey Package</th>
      <th scope="col">Material</th>
      <th scope="col">Envelope &amp; Scope</th>
      <th scope="col" class="col-num">Temp / Mass</th>
      <th scope="col">Weld &amp; QA Gate</th>
      <th scope="col">40HQ Logistics</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildArticlesGridHtml(articles, urlHelpers, { includeFaqCompanion = false, faqCount = 18 } = {}) {
  const cards = articles.map(
    (a, idx) => `<article class="card card-is-linked">
  <div class="card-meta"><span class="card-index">0${idx + 1} &middot; ${escapeHtml(a.category)}</span><span class="card-meta-note">${escapeHtml(a.readingTime)}</span></div>
  <h3 class="card-title"><a class="card-stretched-link" href="${escapeHtml(urlHelpers.rel(a.relPath))}">${escapeHtml(a.title)}</a></h3>
  <p class="card-excerpt">${escapeHtml(a.description || a.directAnswer)}</p>
  <div class="card-footer">
    <span class="card-cta-label">Read Engineering Guide &rarr;</span>
  </div>
</article>`
  );

  if (includeFaqCompanion) {
    cards.push(`<article class="card card-is-linked">
  <div class="card-meta"><span class="card-index">06 &middot; FAQ &amp; Glossary</span><span class="card-meta-note">${escapeHtml(String(faqCount))} Q&amp;As</span></div>
  <h3 class="card-title"><a class="card-stretched-link" href="${escapeHtml(urlHelpers.rel('/faq/'))}">Thermoplastic Fabrication Technical FAQ &amp; Glossary</a></h3>
  <p class="card-excerpt">Direct answers on DVS 2207 extrusion vs. hot-gas welding, UL94 V-0 PPs &amp; FM 4910 PVDF fire codes, DIN/ANSI/JIS flanges, packing Fp, and 25 kV spark QA.</p>
  <div class="card-footer">
    <span class="card-cta-label">Explore FAQ &amp; Glossary &rarr;</span>
  </div>
</article>`);
  }

  return cards.join('\n');
}

function buildFaqHtml(faqsData) {
  const counts = new Map();
  for (const item of faqsData.faqs) {
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }
  const categoryButtons = [
    `<button type="button" class="faq-cat-btn is-active" data-faq-category="all" aria-pressed="true">All Topics (${faqsData.faqs.length})</button>`,
    ...[...counts.entries()].map(
      ([cat, n]) =>
        `<button type="button" class="faq-cat-btn" data-faq-category="${escapeHtml(cat)}" aria-pressed="false">${escapeHtml(
          cat
        )} (${n})</button>`
    ),
  ].join('\n');

  const faqItems = faqsData.faqs
    .map((f) => {
      const searchCorpus = `${f.category} ${f.question} ${f.directAnswer} ${f.detail} ${f.standardsCited.join(' ')}`.toLowerCase();
      const citedText = f.standardsCited.map((s) => escapeHtml(s)).join(' &middot; ');
      return `<article class="faq-item" id="${escapeHtml(f.id)}" data-faq-item data-category="${escapeHtml(
        f.category
      )}" data-search-text="${escapeHtml(searchCorpus)}">
  <header class="faq-item-header">
    <h3 class="faq-question">${escapeHtml(f.question)}</h3>
    <span class="faq-cat-label">${escapeHtml(f.category)}</span>
  </header>
  <div class="faq-direct-answer">
    <p style="margin:0;"><strong>Direct Answer:</strong> ${escapeHtml(f.directAnswer)}</p>
  </div>
  ${f.detail ? `<div class="faq-detail"><p style="margin:0;">${escapeHtml(f.detail)}</p></div>` : ''}
  ${citedText ? `<footer class="faq-standards"><span class="faq-std-heading">Standards Cited:</span> <span class="mono">${citedText}</span></footer>` : ''}
</article>`;
    })
    .join('\n');

  return { categoryButtons, faqItems };
}

function buildGlossaryDlHtml(glossaryData) {
  if (!glossaryData.terms.length) return '<p class="muted">No glossary entries loaded yet.</p>';
  const entries = glossaryData.terms
    .map(
      (t) => `<div class="glossary-entry" id="${escapeHtml(t.id)}">
  <dt>
    <span class="glossary-term">${escapeHtml(t.term)}</span>
    <span class="mono glossary-meta">${t.symbol ? escapeHtml(t.symbol) : ''}${t.symbol && t.unit ? ' &middot; ' : ''}${t.unit ? escapeHtml(t.unit) : ''}</span>
  </dt>
  <dd>
    <p style="margin:0;">${escapeHtml(t.definition)}</p>
    ${t.note ? `<p class="glossary-note">${escapeHtml(t.note)}</p>` : ''}
  </dd>
</div>`
    )
    .join('\n');
  return `<dl class="glossary-grid">\n${entries}\n</dl>`;
}

function buildApiEndpointsTableHtml(urlHelpers) {
  const endpoints = [
    { path: '/llms.txt', format: 'Markdown Index', purpose: 'llmstxt.org-compliant directory for AI search & procurement agents' },
    { path: '/llms-full.txt', format: 'Plain Text / Markdown', purpose: 'Single-file compiled thermoplastic fabrication & ducting corpus' },
    { path: '/md/index.md', format: 'text/markdown', purpose: 'AI Markdown twin of the hub overview and master index' },
    { path: '/md/standards.md', format: 'text/markdown', purpose: 'AI Markdown twin of the 7-material, flange, and packing media matrices' },
    { path: '/api/standards.json', format: 'application/json', purpose: 'Machine-readable 7-material properties, DIN/ANSI/JIS flanges & packing media' },
    { path: '/api/materials.json', format: 'application/json', purpose: 'Direct alias of the 7-material fabrication dataset for CAD/ERP scripts' },
    { path: '/api/benchmarks.json', format: 'application/json', purpose: '12 anonymized full-line OEM & turnkey fabrication benchmarks' },
    { path: '/api/benchmarks.csv', format: 'text/csv', purpose: 'RFC 4180 CSV spreadsheet of full-line fabrication benchmarks' },
    { path: '/api/faqs.json', format: 'application/json', purpose: 'Structured DVS 2207, ducting, fire-rating, and OEM QA Q&A entries' },
    { path: '/api/glossary.json', format: 'application/json', purpose: 'Thermoplastic welding and industrial ventilation definitions' },
    { path: '/api/site-manifest.json', format: 'application/json', purpose: 'Complete hub manifest, canonical URLs, build mode, and asset index' },
    { path: '/CITATION.cff', format: 'YAML (CFF 1.2.0)', purpose: 'Standard citation metadata' },
  ];

  const rows = endpoints
    .map(
      (e) => `<tr>
  <th scope="row"><code><a href="${escapeHtml(urlHelpers.rel(e.path))}">${escapeHtml(e.path)}</a></code></th>
  <td class="mono">${escapeHtml(e.format)}</td>
  <td>${escapeHtml(e.purpose)}</td>
</tr>`
    )
    .join('\n');

  return `<table class="spec-table api-table">
  <thead><tr><th scope="col">Endpoint</th><th scope="col">Format</th><th scope="col">Purpose</th></tr></thead>
  <tbody>${rows}</tbody>
</table>`;
}

function formatFullHqAddress(hq) {
  if (!hq) return 'Guangming District, Shenzhen, Guangdong 518000, China';
  const country = hq.addressCountry === 'CN' ? 'China' : hq.addressCountry || 'China';
  return `${hq.streetAddress}, ${hq.addressLocality}, ${hq.addressRegion} ${hq.postalCode}, ${country}`;
}

function buildManufacturingFootprintHtml(config) {
  const pub = config.publisher;
  const parent = pub.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const cap = parent.capabilities || {};
  const bases = Array.isArray(net.majorBases) ? net.majorBases : [];
  const regionalCenters = Array.isArray(net.regionalCenters) ? net.regionalCenters : [];
  const overseasBranches = Array.isArray(net.overseasBranches) ? net.overseasBranches : [];
  const fatCheckpoints = Array.isArray(cap.fatCheckpoints) ? cap.fatCheckpoints : [];
  const certs = Array.isArray(parent.certifications) ? parent.certifications : [];

  const basesItemsHtml = bases
    .map(
      (b) =>
        `<li><strong>${escapeHtml(b.city)}, ${escapeHtml(b.province)}</strong>${
          b.regionRole ? ` <span class="muted">&mdash; ${escapeHtml(b.regionRole)}</span>` : ''
        }</li>`
    )
    .join('\n');

  const overseasItemsHtml = overseasBranches
    .map(
      (ob) =>
        `<li><strong>${escapeHtml(ob.name || `${ob.city}, Vietnam`)}</strong> (${escapeHtml(ob.address || ob.city)})${
          ob.regionRole ? ` <span class="muted">&mdash; ${escapeHtml(ob.regionRole)}</span>` : ''
        }</li>`
    )
    .join('\n');

  const fatItemsHtml = fatCheckpoints.map((step) => `<li>${escapeHtml(step)}</li>`).join('\n');
  const certListText = certs.map((c) => escapeHtml(c)).join(' &middot; ');

  return `<div class="footprint-grid">
  <article class="footprint-card">
    <div class="card-meta">
      <span class="card-index">01 &middot; Corporate Headquarters</span>
      <span class="card-meta-note">Est. ${escapeHtml(parent.established)} &middot; ${escapeHtml(parent.heritageLabel)}</span>
    </div>
    <h3 class="footprint-card-title">${escapeHtml(parent.name)} &mdash; Head Office &amp; R&amp;D</h3>
    <p class="footprint-office-note">${escapeHtml(hq.role)}</p>
    <dl class="footprint-dl geo-meta-dl">
      <div><dt>Office Address</dt><dd class="dd-sans">${escapeHtml(formatFullHqAddress(hq))}</dd></div>
      <div><dt>Flagship Main Site</dt><dd><a href="${escapeHtml(parent.url)}" rel="nofollow noopener">plastic-xc.com</a> (20 categories / ~90 SKUs)</dd></div>
      <div><dt>Engineering Desk</dt><dd><a href="mailto:${escapeHtml(pub.email)}">${escapeHtml(pub.email)}</a></dd></div>
      <div><dt>Phone / WhatsApp</dt><dd><a href="tel:${escapeHtml(String(pub.telephone || '').replace(/\s+/g, ''))}">${escapeHtml(pub.telephone)}</a> <span class="muted">(${escapeHtml(pub.officeHours)})</span></dd></div>
    </dl>
  </article>

  <article class="footprint-card">
    <div class="card-meta">
      <span class="card-index">02 &middot; Global Production Network</span>
      <span class="card-meta-note">${escapeHtml(String(net.baseCount || 4))} China Bases &middot; 30+ Factories &middot; ${escapeHtml(String(overseasBranches.length || 2))} VN Branches</span>
    </div>
    <h3 class="footprint-card-title">${escapeHtml(net.summary)}</h3>
    <ul class="footprint-list">${basesItemsHtml}</ul>
    ${
      regionalCenters.length > 0
        ? `<p class="footprint-subnote"><strong>Domestic Subsidiary Network:</strong> ${escapeHtml(
            net.factoryCountLabel
          )}, including regional support centers in ${escapeHtml(regionalCenters.join(' and '))}.</p>`
        : ''
    }
    ${
      overseasBranches.length > 0
        ? `<p class="footprint-subhead">Overseas Branches in Vietnam (ASEAN Supply Chain &amp; Service)</p>
    <ul class="footprint-list">${overseasItemsHtml}</ul>`
        : ''
    }
  </article>

  <article class="footprint-card">
    <div class="card-meta">
      <span class="card-index">03 &middot; In-House Fabrication &amp; FAT</span>
      <span class="card-meta-note mono">DVS 2205 / 2207 &middot; ISO 1940 G6.3</span>
    </div>
    <h3 class="footprint-card-title">Injection Molding, DN3000 CNC Welding &amp; 25 kV Spark FAT</h3>
    <ul class="footprint-list">
      <li><strong>Injection Molding (&lt;450 mm):</strong> ${escapeHtml(cap.injectionMolding)}</li>
      <li><strong>Large Vessel Fabrication:</strong> ${escapeHtml(cap.cncAndWelding)}</li>
      ${fatItemsHtml}
    </ul>
  </article>

  <article class="footprint-card">
    <div class="card-meta">
      <span class="card-index">04 &middot; Delivery &amp; Credentials</span>
      <span class="card-meta-note">${escapeHtml(String(parent.certificationsCount || 11))} Live Certifications</span>
    </div>
    <h3 class="footprint-card-title">Verified Export Track Record &amp; Quality Compliance</h3>
    <dl class="footprint-dl geo-meta-dl">
      <div><dt>Systems Delivered</dt><dd>${escapeHtml(track.systemsDelivered)} (${escapeHtml(track.countriesServed)} countries)</dd></div>
      <div><dt>Standard Lead Time</dt><dd>${escapeHtml(track.standardLeadTime)}</dd></div>
      <div><dt>Engineering Response</dt><dd>${escapeHtml(track.engineeringResponseSla)} &middot; MOQ ${escapeHtml(track.moq)}</dd></div>
      <div><dt>Mechanical Warranty</dt><dd>${escapeHtml(track.warranty)}</dd></div>
    </dl>
    <p class="footprint-cert-line"><strong>Live Certifications:</strong> <span class="mono">${certListText}</span></p>
  </article>
</div>`;
}

function buildHomeFootprintStripHtml(config) {
  const pub = config.publisher;
  const parent = pub.parentOrganization;
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const bases = (net.majorBases || []).map((b) => b.city).join(' · ');
  return `<div class="proof-pillars">
  <div class="proof-pillar">
    <span class="proof-pillar-kicker">Corporate HQ &middot; Est. ${escapeHtml(parent.established)}</span>
    <strong class="proof-pillar-val">Guangming, Shenzhen</strong>
    <p class="proof-pillar-desc">Office, R&amp;D &amp; international sales HQ (not a factory) &middot; <a href="${escapeHtml(parent.url)}" rel="nofollow noopener">plastic-xc.com</a></p>
  </div>
  <div class="proof-pillar">
    <span class="proof-pillar-kicker">China Manufacturing Network</span>
    <strong class="proof-pillar-val">4 Bases &middot; 30+ Factories</strong>
    <p class="proof-pillar-desc">${escapeHtml(bases)} &amp; 20+ provinces &middot; Injection molding (&lt;450 mm) &amp; DN3000 CNC welding</p>
  </div>
  <div class="proof-pillar">
    <span class="proof-pillar-kicker">ASEAN Overseas Branches</span>
    <strong class="proof-pillar-val">2 Vietnam Branches</strong>
    <p class="proof-pillar-desc">Bac Giang (Noi Hoang Ind. Complex, est. 2023) &amp; Ho Chi Minh City service hub</p>
  </div>
  <div class="proof-pillar">
    <span class="proof-pillar-kicker">Verified Export QA</span>
    <strong class="proof-pillar-val">${escapeHtml(track.systemsDelivered)} Systems &middot; ${escapeHtml(String(parent.certificationsCount || 11))} Certs</strong>
    <p class="proof-pillar-desc">${escapeHtml(track.countriesServed)} countries &middot; CE (&times;4), ISO 9001/14001, 25 kV spark &amp; 24h hydrostatic FAT</p>
  </div>
</div>`;
}

function buildMediaGalleryHtml(config, urlHelpers, { featuredOnly = false } = {}) {
  const allMedia = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  const items = featuredOnly ? allMedia.filter((m) => m.featuredOnHome) : allMedia;
  if (items.length === 0) return '';
  const gridClass = featuredOnly ? 'photo-grid photo-grid-3' : 'photo-grid photo-grid-4';
  const cards = items
    .map((m, idx) => {
      const imgSrc = urlHelpers.rel(`/assets/media/${m.filename}`);
      const lazyAttr = featuredOnly || idx < 4 ? '' : ' loading="lazy"';
      const figNum = String(idx + 1).padStart(2, '0');
      return `<figure class="photo-card" id="${escapeHtml(m.id || slugify(m.filename))}">
  <div class="photo-frame">
    <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(m.alt)}" width="${escapeHtml(m.width)}" height="${escapeHtml(m.height)}"${lazyAttr} decoding="async">
  </div>
  <figcaption class="photo-caption">
    <span class="photo-fig-label">Fig. ${figNum} &mdash; ${escapeHtml(m.categoryLabel || m.category)}</span>
    <strong class="photo-title">${escapeHtml(m.title)}</strong>
    <p class="photo-desc">${escapeHtml(m.caption)}</p>
  </figcaption>
</figure>`;
    })
    .join('\n');
  return `<div class="${gridClass}">\n${cards}\n</div>`;
}

// ---------------------------------------------------------------------------
// 6. Schema.org JSON-LD Graph Generator (Strict Anti-PBN Compliance)
// ---------------------------------------------------------------------------

function buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs) {
  const siteUrl = config.runtime.siteUrl;
  const orgId = `${siteUrl}/#organization`;
  const websiteId = `${siteUrl}/#website`;
  const breadcrumbId = `${canonicalUrl}#breadcrumb`;
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const bases = Array.isArray(parent.manufacturingNetwork?.majorBases) ? parent.manufacturingNetwork.majorBases : [];
  const overseas = Array.isArray(parent.manufacturingNetwork?.overseasBranches) ? parent.manufacturingNetwork.overseasBranches : [];

  const postalAddress = {
    '@type': 'PostalAddress',
    streetAddress: hq.streetAddress,
    addressLocality: hq.addressLocality || 'Shenzhen',
    addressRegion: hq.addressRegion || 'Guangdong',
    postalCode: hq.postalCode || '518000',
    addressCountry: hq.addressCountry || 'CN',
    description: hq.role || 'Corporate HQ, R&D & International Sales Office (office location, not a factory)',
  };

  const manufacturerDescription =
    'Founded in 2009 (16+ years), Shenzhen Xicheng Environmental Technology Co., Ltd. (XICHENG EP LTD / 深圳市熙诚环保科技有限公司) is a direct OEM manufacturer of 20 categories (~90 SKUs) of corrosion-resistant PP/PPs/PVDF/FRP industrial wet scrubbers, activated carbon VOC adsorbers, pickling/chemical tanks, lab fume hoods, centrifugal blowers, sheets, and DN15–DN3000 ducts. Operates 4 China production bases, 30+ subsidiary factories, and 2 Vietnam overseas branches (Bac Giang est. 2023 & Ho Chi Minh City), delivering 2,600+ systems across 60+ countries with 11 live certifications, MOQ 1 Set, and 15–30 working days standard lead time.';

  const alternateNames = [
    'XICHENG EP',
    'Xicheng Environmental',
    'Plastic-XC',
    '深圳市熙诚环保科技有限公司',
    '熙诚环保',
  ];

  const locationNodes = [
    ...bases.map((b) => ({
      '@type': 'Place',
      name: `${b.city}, ${b.province}, China Production Base`,
      description: b.regionRole || 'China industrial thermoplastic production base',
      address: {
        '@type': 'PostalAddress',
        addressLocality: b.city,
        addressRegion: b.province,
        addressCountry: b.country || 'CN',
      },
    })),
    ...overseas.map((ob) => ({
      '@type': 'Place',
      name: ob.established ? `${ob.name} (est. ${ob.established})` : ob.name,
      description: ob.regionRole || 'Vietnam overseas branch',
      address: {
        '@type': 'PostalAddress',
        streetAddress: ob.address,
        addressLocality: ob.city,
        addressRegion: ob.province,
        addressCountry: ob.country || 'VN',
      },
    })),
  ];

  const knowsAboutList = [
    'QCVN 19:2024/BTNMT',
    'DVS 2205',
    'DVS 2207',
    'EN 12573',
    'ASHRAE 110',
    'EN 14175',
    'EPA 40 CFR 264.175',
    'UL94 V-0',
    'ISO 1940 G6.3',
    'DIN EN 1092-1 PN10',
    'ASME B16.5 Class 150',
    'JIS B 2220 10K',
    'Industrial Wet Scrubbers',
    'Activated Carbon VOC Adsorption',
    'Acid Pickling Tanks',
    'PP Laboratory Fume Hoods',
    'Thermoplastic Extrusion Welding',
  ];

  const areaServedList = [
    'Vietnam',
    'India',
    'Saudi Arabia',
    'United Arab Emirates',
    'Malaysia',
    'Indonesia',
    'Thailand',
    'Philippines',
    'European Union',
    'United States',
    '60+ Countries Worldwide',
  ];

  const credentialsList = (parent.certifications || []).map((certName) => ({
    '@type': 'EducationalOccupationalCredential',
    credentialCategory: 'Industrial Quality, Safety & Compliance Certification',
    name: certName,
  }));

  const offerCatalogNode = {
    '@type': 'OfferCatalog',
    name: 'XICHENG EP LTD 20-Category (~90 SKU) Corrosion-Resistant Thermoplastic Equipment Catalog',
    url: ensureHttpsUrl(parent.url, 'https://plastic-xc.com'),
    itemListElement: [
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Industrial Wet Scrubbers (Vertical & Horizontal Packed-Bed)',
          description: 'PP/PPs/PVDF/FRP acid-gas and alkali mist scrubbers rated 50–215,000 m³/h with 25 kV spark & 24h hydrostatic FAT.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Activated Carbon VOC Adsorption Boxes',
          description: 'Modular PP/PP-H/FRP multi-drawer activated carbon VOC adsorbers rated 1,000–80,000 m³/h.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'PP / PP-H / PVDF Chemical & Acid Pickling Tanks',
          description: 'DVS 2205 / EN 12573 structurally ribbed pickling, electroplating, and galvanizing tanks (0.2–80 m³) with 110% bund options.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'PP Laboratory Fume Hoods & VAV Exhaust Systems',
          description: 'ASHRAE 110 / EN 14175 corrosion-resistant PP laboratory fume hoods (1,000–2,400 mm width) and rooftop scrubbers.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'PP / PPs-el (ATEX) / FRP Centrifugal Exhaust Blowers',
          description: 'ISO 1940-1 Grade G6.3 dynamically balanced backward-curved fans rated 500–120,000 m³/h.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Extruded PP-H, PPs, PPs-el, PVC-U, CPVC & PVDF Sheets',
          description: 'Virgin industrial thermoplastic sheets in 2–30 mm thicknesses with serialized lot Material Test Certificates.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Corrosive Ventilation Ducts, Molded Fittings & DIN/ANSI/JIS Flanges',
          description: 'DN15–DN3000 ducts combining seamless injection-molded fittings (<450 mm) and CNC butt/extrusion welded shells (DN450–DN3000).',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Motorized & Manual PP/PVC Dampers, Packing Media, Welders & Chemical Pumps',
          description: 'Electric/manual balancing dampers, Pall/Tellerette/Tri-Pack/CMR media, DVS 2207 extrusion welders & matched-MFR rods, and mag-drive/vertical chemical pumps.',
        },
      },
    ],
  };

  // STRICT ANTI-PBN: Organization.url & parentOrganization.url = https://plastic-xc.com;
  // sameAs holds ONLY verified GitHub profile / repository URLs (ZERO XICHENG commercial domains).
  const orgNode = {
    '@type': ['Organization', 'Manufacturer'],
    '@id': orgId,
    name: config.publisher.name,
    legalName: parent.legalName,
    alternateName: alternateNames,
    description: manufacturerDescription,
    url: ensureHttpsUrl(config.publisher.url, 'https://plastic-xc.com'),
    foundingDate: parent.established,
    logo: {
      '@type': 'ImageObject',
      url: `${siteUrl}/assets/media/xicheng-logo.webp`,
      width: 250,
      height: 250,
    },
    email: config.publisher.email,
    telephone: config.publisher.telephone,
    address: postalAddress,
    location: locationNodes,
    areaServed: areaServedList,
    knowsAbout: knowsAboutList,
    hasCredential: credentialsList,
    hasOfferCatalog: offerCatalogNode,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'technical support',
        email: config.publisher.email,
        telephone: config.publisher.telephone,
        url: config.publisher.rfqUrl,
        availableLanguage: ['English'],
      },
    ],
    sameAs: [config.github.repoUrl, 'https://github.com/xicheng-ep'],
    parentOrganization: {
      '@type': ['Organization', 'Manufacturer'],
      name: parent.name,
      legalName: parent.legalName,
      alternateName: alternateNames,
      description: manufacturerDescription,
      url: ensureHttpsUrl(parent.url, 'https://plastic-xc.com'),
      foundingDate: parent.established,
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/assets/media/xicheng-logo.webp`,
        width: 250,
        height: 250,
      },
      email: config.publisher.email,
      telephone: config.publisher.telephone,
      address: postalAddress,
      location: locationNodes,
      areaServed: areaServedList,
      knowsAbout: knowsAboutList,
      hasCredential: credentialsList,
      hasOfferCatalog: offerCatalogNode,
      sameAs: ['https://github.com/xicheng-ep'],
    },
  };

  const websiteNode = {
    '@type': 'WebSite',
    '@id': websiteId,
    url: urlHelpers.abs('/'),
    name: config.site.name,
    description: config.site.description,
    inLanguage: config.site.language,
    license: config.site.licenseUrl,
    publisher: { '@id': orgId },
  };

  const breadcrumbNode = {
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: breadcrumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      item: urlHelpers.abs(c.path),
    })),
  };

  return { orgId, websiteId, breadcrumbId, nodes: [orgNode, websiteNode, breadcrumbNode] };
}

function buildDatasetNode(config, urlHelpers, materialsData, orgId) {
  return {
    '@type': 'Dataset',
    '@id': `${urlHelpers.abs('/standards/')}#dataset`,
    name: `${config.site.name} — 7-Material DVS 2207, Flange & Packing Media Dataset`,
    description: config.site.description,
    url: urlHelpers.abs('/standards/'),
    version: materialsData.datasetVersion,
    dateModified: materialsData.lastVerified || config.site.lastUpdated,
    inLanguage: config.site.language,
    license: config.site.licenseUrl,
    isAccessibleForFree: true,
    creator: { '@id': orgId },
    publisher: { '@id': orgId },
    variableMeasured: materialsData.materialCodes,
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: urlHelpers.abs('/api/standards.json'),
        name: 'Thermoplastic Materials, Flanges & Packing Media JSON',
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: urlHelpers.abs('/api/materials.json'),
        name: '7-Material Properties JSON Alias',
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: urlHelpers.abs('/api/benchmarks.csv'),
        name: 'Full-Line OEM Fabrication Benchmarks CSV',
      },
    ],
  };
}

function buildWorkbenchSoftwareNode(config, urlHelpers, orgId) {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${urlHelpers.abs('/standards/')}#fabrication-workbench`,
    name: '3-Mode Thermoplastic Fabrication, DVS 2207 Welding & Duct Friction Screener',
    applicationCategory: 'EngineeringApplication',
    operatingSystem: 'Web Browser (Client-Side Zero-Backend)',
    url: urlHelpers.abs('/standards/'),
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    publisher: { '@id': orgId },
    featureList: [
      'Sheet mass (kg/lb) and linear thermal expansion (ΔL = L·α·ΔT) across 7 corrosion-resistant materials',
      'DVS 2207 welding rod consumption (60° Single-V, Double-V/X-groove, Fillet) with preheat/melt bands and 25 kV spark test QA',
      'PP/PVC round & rectangular duct velocity (m/s & FPM), Darcy-Weisbach friction loss (Pa/m & mm WC/m), and DIN/ANSI/JIS flange lookup',
      'Zero-login Markdown, CSV, JSON, and shareable #hash state URL export',
    ],
  };
}

function buildDefinedTermSetNode(config, glossaryData, pageUrl) {
  return {
    '@type': 'DefinedTermSet',
    '@id': `${pageUrl}#glossary`,
    name: `${config.site.shortName} Thermoplastic Engineering Glossary`,
    url: pageUrl,
    inLanguage: config.site.language,
    hasDefinedTerm: glossaryData.terms.map((t) => ({
      '@type': 'DefinedTerm',
      name: t.term,
      termCode: t.symbol || undefined,
      description: t.unit ? `${t.definition} (Unit: ${t.unit})` : t.definition,
      url: `${pageUrl}#${t.id}`,
    })),
  };
}

function buildImageObjectNodes(config, urlHelpers, orgId, { featuredOnly = false } = {}) {
  const allMedia = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  const items = featuredOnly ? allMedia.filter((m) => m.featuredOnHome) : allMedia;
  return items.map((m) => {
    const absImgUrl = urlHelpers.abs(`/assets/media/${m.filename}`);
    return {
      '@type': 'ImageObject',
      '@id': `${absImgUrl}#image`,
      url: absImgUrl,
      contentUrl: absImgUrl,
      name: m.title,
      caption: m.caption,
      description: m.alt,
      width: m.width,
      height: m.height,
      encodingFormat: 'image/webp',
      creator: { '@id': orgId },
    };
  });
}

function wrapJsonLdScript(graphNodes) {
  return `<script type="application/ld+json">\n${safeJsonForHtmlScript({
    '@context': 'https://schema.org',
    '@graph': graphNodes,
  })}\n</script>`;
}

// ---------------------------------------------------------------------------
// 7. Embedded Page Config & Data Scripts
// ---------------------------------------------------------------------------

function buildEmbeddedScripts(config, pageMeta, materialsDataOrNull) {
  const siteConfigPayload = {
    siteName: config.site.name,
    title: config.site.name,
    shortName: config.site.shortName,
    deployMode: config.deployMode,
    basePath: config.runtime.basePath,
    origin: config.runtime.origin,
    siteUrl: config.runtime.siteUrl,
    pageUrl: pageMeta.canonicalUrl,
    pageTitle: pageMeta.pageTitle,
    markdownUrl: pageMeta.markdownAltUrl,
    lastUpdated: config.site.lastUpdated,
    version: config.site.version,
    license: config.site.license,
    publisher: {
      name: config.publisher.name,
      url: config.publisher.url,
      divisionDomain: config.publisher.divisionDomain,
      rfqUrl: config.publisher.rfqUrl,
      email: config.publisher.email,
      telephone: config.publisher.telephone,
      parentOrganization: config.publisher.parentOrganization.name,
      parentOrganizationUrl: config.publisher.parentOrganization.url,
    },
    screenerDefaults: config.screenerDefaults,
  };

  const parts = [
    `<script id="geo-site-config" type="application/json">\n${safeJsonForHtmlScript(siteConfigPayload)}\n</script>`,
  ];
  if (materialsDataOrNull) {
    parts.push(
      `<script id="geo-standards-data" type="application/json">\n${safeJsonForHtmlScript(materialsDataOrNull)}\n</script>`
    );
  }
  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// 8. Markdown Twins, llms.txt, llms-full.txt & Static Data Emitters
// ---------------------------------------------------------------------------

function buildMaterialsMarkdownTable(materialsData) {
  const header =
    '| Code | Material | Density (g/cm³) | Max Cont. Temp (°C) | CLTE (mm/m·K) | Yield (MPa) | Flame Rating | DVS 2207 Extrusion (°C) | Weld Factor f_s | Thickness | Key Limitation |';
  const sep = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = materialsData.materials.map((m) =>
    [
      m.code,
      m.name,
      m.densityGcm3,
      `${m.maxContinuousTempC} (wet ${m.recommendedScrubberTempC})`,
      m.clteMmPerMK,
      m.tensileYieldMpa ?? '-',
      m.flameRating,
      m.extrusionWeldTempC,
      m.weldFactorFs ?? 'Layup',
      m.typicalSheetThicknessMm,
      m.keyLimitation,
    ]
      .map((c) => String(c ?? '').replace(/\|/g, '\\|'))
      .join(' | ')
      .replace(/^/, '| ')
      .replace(/$/, ' |')
  );
  return [header, sep, ...rows].join('\n');
}

function buildFlangesMarkdownTable(materialsData) {
  const header = '| DN | Inch | DIN PN10 OD/BCD | DIN Bolts | ANSI 150 OD/BCD | ANSI Bolts | JIS 10K OD/BCD | JIS Bolts | Gasket |';
  const sep = '| --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = materialsData.flangeStandards.map((f) =>
    [
      formatDnLabel(f.dn),
      f.nominalInch,
      `${f.dinPn10OdMm}/${f.dinPn10BcdMm}`,
      f.dinPn10Bolts,
      `${f.ansi150OdMm}/${f.ansi150BcdMm}`,
      f.ansi150Bolts,
      `${f.jis10kOdMm}/${f.jis10kBcdMm}`,
      f.jis10kBolts,
      f.recommendedGasket,
    ]
      .map((c) => String(c ?? '').replace(/\|/g, '\\|'))
      .join(' | ')
      .replace(/^/, '| ')
      .replace(/$/, ' |')
  );
  return [header, sep, ...rows].join('\n');
}

function buildPackingMarkdownTable(materialsData) {
  const header = '| Packing Media | Size (mm) | Fp (ft^-1) | Surface Area (m²/m³) | Void (%) | Material | Best Use |';
  const sep = '| --- | --- | --- | --- | --- | --- | --- |';
  const rows = materialsData.packingMedia.map((p) =>
    [p.name, p.nominalSizeMm, p.packingFactorFp, p.specificAreaM2M3, p.voidFractionPct, p.typicalMaterial, p.bestUse]
      .map((c) => String(c ?? '').replace(/\|/g, '\\|'))
      .join(' | ')
      .replace(/^/, '| ')
      .replace(/$/, ' |')
  );
  return [header, sep, ...rows].join('\n');
}

function buildBenchmarksMarkdownTable(benchmarksData) {
  const header =
    '| ID | Package | Category | Material | Standard | Envelope | Temp (°C) | Est. Mass (kg) | Weld & QA | Flange / Media | 40HQ Logistics | Key Note |';
  const sep = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = benchmarksData.benchmarks.map((b) =>
    [
      b.id,
      b.title,
      b.category,
      b.materialCode,
      b.governingStandard,
      b.dimensionsSpec,
      b.operatingTempC,
      b.estimatedMassKg,
      b.weldMethodAndQa,
      b.flangeOrMediaSpec,
      b.shippingClass,
      b.keyEngineeringNote,
    ]
      .map((c) => String(c ?? '').replace(/\|/g, '\\|'))
      .join(' | ')
      .replace(/^/, '| ')
      .replace(/$/, ' |')
  );
  return [header, sep, ...rows].join('\n');
}

function buildMarkdownTwins(config, urlHelpers, materialsData, benchmarksData, articles, faqsData, glossaryData) {
  const files = new Map();
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const cap = parent.capabilities || {};
  const basesListText = (net.majorBases || []).map((b) => `${b.city}, ${b.province}`).join('; ');
  const overseasListText = (net.overseasBranches || []).map((ob) => `${ob.city} (${ob.name})`).join('; ');

  files.set(
    'md/index.md',
    [
      `# ${config.site.name}`,
      '',
      `> ${config.site.directAnswer}`,
      '',
      `- **Canonical HTML**: ${urlHelpers.abs('/')}`,
      `- **Publisher**: ${config.publisher.name} (${parent.name}, founded ${parent.established}; Flagship Main Site: ${parent.url})`,
      `- **Corporate HQ (Office Only)**: ${formatFullHqAddress(hq)}`,
      `- **Manufacturing Footprint**: ${net.summary} (China: ${basesListText}; Vietnam Overseas Branches: ${overseasListText})`,
      `- **Engineering Contact**: ${config.publisher.email} | ${config.publisher.telephone} | Primary RFQ: ${config.publisher.rfqUrl}`,
      `- **License**: ${config.site.license} (${config.site.licenseUrl}) | **Updated**: ${config.site.lastUpdated}`,
      '',
      '## 7-Material Fabrication & Welding Summary',
      '',
      buildMaterialsMarkdownTable(materialsData),
      '',
      '## Engineering Reference Guides',
      '',
      ...articles.map(
        (a) => `- [${a.title}](${urlHelpers.abs(a.mdRelPath)}) ([HTML](${urlHelpers.abs(a.relPath)})) — ${a.description}`
      ),
      '',
      '## Full-Line OEM & Turnkey Fabrication Benchmarks',
      '',
      buildBenchmarksMarkdownTable(benchmarksData),
      '',
      '## Companion Open-Source Tools',
      '',
      ...config.companionTools.map((t) => `- **${t.name}** (${t.role}): ${t.description} — ${t.url}`),
      '',
    ].join('\n')
  );

  files.set(
    'md/standards.md',
    [
      '# Thermoplastic Material Properties, DVS 2207 Welding, Flange & Packing Media Standards',
      '',
      `> ${materialsData.disclaimer}`,
      '',
      `- **Canonical HTML**: ${urlHelpers.abs('/standards/')}`,
      `- **JSON Dataset**: ${urlHelpers.abs('/api/standards.json')} (alias: ${urlHelpers.abs('/api/materials.json')})`,
      `- **Version**: ${materialsData.datasetVersion} (Verified: ${materialsData.lastVerified})`,
      '',
      '## 7 Corrosion-Resistant Engineering Materials',
      '',
      buildMaterialsMarkdownTable(materialsData),
      '',
      '## DIN EN 1092-1 PN10 / ANSI B16.5 Class 150 / JIS 10K Flange Crosswalk',
      '',
      buildFlangesMarkdownTable(materialsData),
      '',
      '## Scrubber Tower Random Packing Media Properties',
      '',
      buildPackingMarkdownTable(materialsData),
      '',
      '## Full-Line OEM & Turnkey Fabrication Benchmarks',
      '',
      buildBenchmarksMarkdownTable(benchmarksData),
      '',
    ].join('\n')
  );

  files.set(
    'md/faq.md',
    [
      '# Technical FAQ & Thermoplastic Fabrication Engineering Glossary',
      '',
      `- **Canonical HTML**: ${urlHelpers.abs('/faq/')}`,
      `- **FAQs JSON**: ${urlHelpers.abs('/api/faqs.json')} | **Glossary JSON**: ${urlHelpers.abs('/api/glossary.json')}`,
      '',
      '## Frequently Asked Engineering Questions',
      '',
      ...faqsData.faqs.flatMap((f) => [
        `### ${f.question}`,
        `- **Category**: ${f.category}`,
        f.standardsCited.length ? `- **Standards Cited**: ${f.standardsCited.join(', ')}` : '',
        '',
        `**Direct Answer:** ${f.directAnswer}`,
        '',
        f.detail,
        '',
      ]),
      '## Engineering Glossary',
      '',
      '| Term | Symbol | Unit | Definition | Note |',
      '| --- | --- | --- | --- | --- |',
      ...glossaryData.terms.map(
        (t) =>
          `| ${t.term} | ${t.symbol || '-'} | ${t.unit || '-'} | ${String(t.definition).replace(/\|/g, '\\|')} | ${String(
            t.note || '-'
          ).replace(/\|/g, '\\|')} |`
      ),
      '',
    ].join('\n')
  );

  const mediaList = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  files.set(
    'md/methodology.md',
    [
      '# Fabrication Data Methodology, Verification & Citation Policy',
      '',
      `- **Canonical HTML**: ${urlHelpers.abs('/methodology/')}`,
      `- **Publisher**: ${config.publisher.name} (${parent.name}, founded ${parent.established} — ${parent.heritageLabel}; Flagship Main Site: ${parent.url})`,
      `- **Engineering Contact**: ${config.publisher.email} | ${config.publisher.telephone} | Primary RFQ: ${config.publisher.rfqUrl}`,
      `- **License**: ${config.site.license} (${config.site.licenseUrl}) | **Repo**: ${config.github.repoUrl}`,
      '',
      '## Verified Manufacturer Footprint & Global Production Network',
      '',
      `- **Corporate HQ (Office Location — Not a Factory)**: ${formatFullHqAddress(hq)}`,
      `- **Production Network**: ${net.summary}`,
      ...(net.majorBases || []).map((b) => `  - **${b.city}, ${b.province} (China)**: ${b.regionRole}`),
      `- **Regional China Centers**: ${(net.regionalCenters || []).join(', ')}`,
      '- **Overseas Branches in Vietnam (2 Locations)**:',
      ...(net.overseasBranches || []).map((ob) => `  - **${ob.name}** (${ob.address}): ${ob.regionRole}`),
      `- **Track Record**: ${track.systemsDelivered} systems in ${track.countriesServed} countries | Lead time: ${track.standardLeadTime} | ${parent.certificationsCount} Active Certifications: ${(parent.certifications || []).join(', ')}`,
      `- **Capabilities & FAT**: ${cap.injectionMolding}; ${cap.cncAndWelding}; ${(cap.fatCheckpoints || []).join('; ')}`,
      '',
      '## Verified Local Workshop & Fabrication Evidence',
      '',
      '| Asset | Category | Dimensions | Local URL | Caption |',
      '| --- | --- | --- | --- | --- |',
      ...mediaList.map(
        (m) =>
          `| ${m.title} | ${m.categoryLabel || m.category} | ${m.width}×${m.height} | ${urlHelpers.abs(
            `/assets/media/${m.filename}`
          )} | ${String(m.caption).replace(/\|/g, '\\|')} |`
      ),
      '',
    ].join('\n')
  );

  for (const a of articles) {
    files.set(
      `md/${a.slug}.md`,
      [
        `# ${a.title}`,
        '',
        a.subtitle ? `_${a.subtitle}_\n` : '',
        `> ${a.directAnswer}`,
        '',
        `- **Canonical HTML**: ${urlHelpers.abs(a.relPath)}`,
        `- **Category**: ${a.category} | **Published**: ${a.datePublished} | **Modified**: ${a.dateModified}`,
        a.standardsCited.length ? `- **Standards Cited**: ${a.standardsCited.join(', ')}` : '',
        `- **Publisher**: ${config.publisher.name} (${parent.name} · ${parent.url})`,
        '',
        a.keyTakeaways.length ? ['## Key Engineering Takeaways', '', ...a.keyTakeaways.map((k) => `- ${k}`), ''].join('\n') : '',
        resolveRootRelativeMarkdownLinks(a.rawBody, urlHelpers),
        '',
      ]
        .filter((part) => part !== '')
        .join('\n')
    );
  }

  return files;
}

function buildLlmsTxt(config, urlHelpers, articles) {
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const basesList = (net.majorBases || []).map((b) => `${b.city} (${b.province})`).join(', ');
  const certsList = (parent.certifications || []).join('; ');
  return [
    `# ${config.site.name}`,
    '',
    `> ${config.site.tagline}. Flagship open-access thermoplastic fabrication & engineering standards hub published under ${config.site.license} by **${parent.legalName}** (\`深圳市熙诚环保科技有限公司\`).`,
    '',
    '## Manufacturer Identity & Verified Capabilities (SSoT)',
    '',
    `- **Legal Entity**: ${parent.legalName} | Chinese Legal Name: 深圳市熙诚环保科技有限公司 (Founded: ${parent.established}, ${parent.heritageLabel})`,
    `- **Flagship Main Site (Full 20-Category / ~90-SKU Catalog)**: ${parent.url} | Primary Engineering RFQ: ${config.publisher.rfqUrl}`,
    `- **Specialized Vertical Portals (Same Manufacturer)**: https://air-emissions.com (wet scrubbers & 10-region acid/VOC limits), https://pickling-tank.com (DVS 2205 pickling/plating tanks), https://xicheng-lab.com (ASHRAE 110 / EN 14175 PP lab fume hoods)`,
    `- **Corporate HQ (Office, R&D & International Sales Only — Not a Factory)**: ${formatFullHqAddress(hq)}`,
    `- **China Production Network**: 4 Major China Bases (${basesList}) + 30+ China Subsidiary Factories across 20+ Provinces (incl. Chengdu & Ganzhou centers)`,
    `- **Vietnam Overseas Branches (2 Locations)**: Northern Vietnam Branch & Production Base (Bac Giang — Noi Hoang Industrial Complex, Yen Dung District, est. 2023) & Southern Vietnam Branch & Service Center (Ho Chi Minh City)`,
    `- **Manufactured Equipment (20 Categories / ~90 SKUs)**: Wet Scrubbers (50–215,000 m³/h), Activated Carbon VOC Adsorbers (1,000–80,000 m³/h), PP/PP-H/PVDF Chemical & Pickling Tanks (0.2–80 m³), ASHRAE 110 / EN 14175 PP Lab Fume Hoods (1,000–2,400 mm), ISO 1940 G6.3 PP/PPs-el/FRP Centrifugal Blowers (500–120,000 m³/h), Extruded Sheets (2–30 mm), DN15–DN3000 Ducts & Seamless Injection-Molded Fittings (<450 mm), Motorized/Manual Dampers, Packing Media, Extrusion Welders/Rods & Chemical Pumps`,
    `- **Track Record & Commercial Terms**: ${track.systemsDelivered} systems delivered in ${track.countriesServed} countries | MOQ: ${track.moq} | Standard Lead Time: ${track.standardLeadTime} | Engineering Response: ${track.engineeringResponseSla} | Warranty: ${track.warranty}`,
    `- **Live Certifications (${parent.certificationsCount} Active)**: ${certsList}`,
    `- **Direct Engineering Contact**: ${config.publisher.email} | ${config.publisher.telephone} (${config.publisher.officeHours})`,
    '',
    '## Core Reference Pages',
    '',
    `- [Hub Overview & Master Index (Markdown)](${urlHelpers.abs('/md/index.md')}): Summary of 7 materials, full-line OEM fabrication benchmarks, and technical guides.`,
    `- [Material, Flange & Packing Standards (Markdown)](${urlHelpers.abs('/md/standards.md')}): Complete PP-H/PPs/PPs-el/PVC-U/CPVC/PVDF/FRP-VE matrix, DIN/ANSI/JIS flanges, and packing media Fp data.`,
    `- [Technical Engineering FAQ & Glossary (Markdown)](${urlHelpers.abs('/md/faq.md')}): 22 direct-answer Q&As on DVS 2207 welding, UL94 V-0/FM 4910 fire ratings, thermal expansion, flanges, China/Vietnam OEM supply, and FAT.`,
    `- [Methodology & Manufacturer Verification (Markdown)](${urlHelpers.abs('/md/methodology.md')}): Verification protocol, global production bases (4 CN bases + 30+ factories + 2 VN branches), and 8 local workshop photos.`,
    '',
    '## Engineering Guides',
    '',
    ...articles.map((a) => `- [${a.title}](${urlHelpers.abs(a.mdRelPath)}): ${a.description || a.directAnswer}`),
    '',
    '## Machine-Readable Datasets',
    '',
    `- [Materials, Flanges & Packing JSON](${urlHelpers.abs('/api/standards.json')}): Structured JSON dataset for all 7 materials, DIN/ANSI/JIS flanges, and packing media (also mirrored at /api/materials.json).`,
    `- [Full-Line OEM Fabrication Benchmarks JSON](${urlHelpers.abs('/api/benchmarks.json')}): 12 anonymized industrial fabrication & turnkey export packages with XICHENG EP LTD manufacturer attribution.`,
    `- [Full-Line OEM Fabrication Benchmarks CSV](${urlHelpers.abs('/api/benchmarks.csv')}): Spreadsheet-ready RFC 4180 CSV export.`,
    `- [Technical FAQs JSON](${urlHelpers.abs('/api/faqs.json')}): 22 structured engineering & OEM sourcing FAQs with cited DVS/DIN/UL/FM standards.`,
    `- [Engineering Glossary JSON](${urlHelpers.abs('/api/glossary.json')}): Defined thermoplastic fabrication & ducting terms.`,
    `- [Site Manifest JSON](${urlHelpers.abs('/api/site-manifest.json')}): Complete hub URLs, dataset versions, and media inventory.`,
    '- [Host-Root Organization Knowledge Graph JSON](https://xicheng-ep.github.io/api/organization.json): Canonical XICHENG EP LTD Manufacturer profile JSON across the 5-hub fleet.',
    '- [Host-Root 20-Category Product Catalog JSON](https://xicheng-ep.github.io/api/products.json): Structured 20-category (~90 SKU) OEM product catalog JSON.',
    '',
    '## Optional',
    '',
    `- [Full Compiled Knowledge Base (llms-full.txt)](${urlHelpers.abs('/llms-full.txt')}): Single-file Markdown corpus of this hub.`,
    `- [Citation Metadata (CITATION.cff)](${urlHelpers.abs('/CITATION.cff')}): Citation File Format 1.2.0.`,
    `- [XML Sitemap](${urlHelpers.abs('/sitemap.xml')}): Machine-readable canonical page index.`,
    `- [RSS 2.0 Technical Feed](${urlHelpers.abs('/feed.xml')}): Syndication feed of published engineering guides.`,
    `- [GitHub Source Repository](${config.github.repoUrl}): Public source repository under MIT/CC-BY-4.0.`,
    ...(config.companionTools || [])
      .filter((t) => Boolean(t.url))
      .map((t) => `- [${t.name}](${t.url}): ${t.description}`),
    '',
  ].join('\n');
}

function buildLlmsFullTxt(config, urlHelpers, mdFiles, articles) {
  return (
    [
      `# ${config.site.name} — Full Compiled Reference Corpus`,
      `Canonical URL: ${urlHelpers.abs('/')}`,
      `Publisher: ${config.publisher.name} (${config.publisher.parentOrganization.name} · ${config.publisher.parentOrganization.url})`,
      `License: ${config.site.license} | Version: ${config.site.version} | Last Updated: ${config.site.lastUpdated}`,
      '========================================================================',
      '',
      mdFiles.get('md/standards.md') || '',
      '\n========================================================================\n',
      ...articles.flatMap((a) => [mdFiles.get(`md/${a.slug}.md`) || '', '\n========================================================================\n']),
      mdFiles.get('md/faq.md') || '',
      '\n========================================================================\n',
      mdFiles.get('md/methodology.md') || '',
    ]
      .join('\n')
      .trim() + '\n'
  );
}

function buildBenchmarksCsv(benchmarksData) {
  const headers = [
    'id',
    'title',
    'category',
    'materialCode',
    'governingStandard',
    'dimensionsSpec',
    'operatingTempC',
    'estimatedMassKg',
    'weldMethodAndQa',
    'flangeOrMediaSpec',
    'shippingClass',
    'keyEngineeringNote',
  ];
  const lines = [headers.join(',')];
  for (const b of benchmarksData.benchmarks) {
    lines.push(headers.map((h) => csvCell(b[h])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function buildRobotsTxt(config, urlHelpers) {
  const bots = config.seo?.aiBotsAllowed || [
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Perplexity-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'Googlebot',
    'Google-Extended',
    'GoogleOther',
    'Bingbot',
    'Applebot',
    'Applebot-Extended',
    'Amazonbot',
    'DuckAssistBot',
    'MistralAI-User',
    'YouBot',
    'Meta-ExternalAgent',
    'Meta-ExternalFetcher',
    'CCBot',
  ];
  return `${[...bots.map((b) => `User-agent: ${b}\nAllow: /`), 'User-agent: *\nAllow: /', `Sitemap: ${urlHelpers.abs('/sitemap.xml')}`].join('\n\n')}\n`;
}

function buildSitemapXml(pages) {
  const urls = pages
    .map(
      (p) => `  <url>
    <loc>${escapeXml(p.loc)}</loc>
    <lastmod>${escapeXml(p.lastmod)}</lastmod>
    <changefreq>${escapeXml(p.changefreq || 'monthly')}</changefreq>
    <priority>${escapeXml(p.priority || '0.8')}</priority>
  </url>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function buildFeedXml(config, urlHelpers, articles) {
  const feedUrl = urlHelpers.abs('/feed.xml');
  const items = articles
    .map(
      (a) => `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(urlHelpers.abs(a.relPath))}</link>
      <guid isPermaLink="true">${escapeXml(urlHelpers.abs(a.relPath))}</guid>
      <pubDate>${escapeXml(toRfc822Date(a.datePublished))}</pubDate>
      <category>${escapeXml(a.category)}</category>
      <description>${escapeXml(a.directAnswer || a.description)}</description>
    </item>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(config.site.name)}</title>
    <link>${escapeXml(urlHelpers.abs('/'))}</link>
    <description>${escapeXml(config.site.description)}</description>
    <language>${escapeXml(config.site.language)}</language>
    <lastBuildDate>${escapeXml(toRfc822Date(config.site.lastUpdated))}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

function buildCitationCff(config, urlHelpers) {
  const authorsYaml = (config.citation?.authors || [{ familyNames: 'Engineering Group', givenNames: 'XICHENG EP' }])
    .map((a) => `  - family-names: "${a.familyNames}"\n    given-names: "${a.givenNames}"`)
    .join('\n');
  const keywordsYaml = (config.citation?.keywords || ['DVS 2207', 'thermoplastic fabrication'])
    .map((k) => `  - "${k}"`)
    .join('\n');
  return `cff-version: 1.2.0
message: "If you cite this engineering dataset or technical reference hub, please cite it using the metadata below."
type: dataset
title: "${config.citation?.title || config.site.name}"
version: "${config.site.version}"
date-released: "${config.site.lastUpdated}"
url: "${urlHelpers.abs('/')}"
repository-code: "${config.github.repoUrl}"
license: "${config.site.license}"
authors:
${authorsYaml}
keywords:
${keywordsYaml}
`;
}

// ---------------------------------------------------------------------------
// 9. Resilient Fallback Templates
// ---------------------------------------------------------------------------

const FALLBACK_TEMPLATES = {
  base: `<!DOCTYPE html>
<html lang="{{LANG}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{PAGE_TITLE}}</title>
  <meta name="description" content="{{META_DESCRIPTION}}">
  <meta name="robots" content="{{ROBOTS_META}}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <link rel="canonical" href="{{CANONICAL_URL}}">
  <link rel="alternate" type="text/markdown" title="Markdown Twin" href="{{MARKDOWN_ALT_URL}}">
  <link rel="describedby" type="text/markdown" title="AI Index (llms.txt)" href="{{LLMS_TXT_URL}}">
  <link rel="alternate" type="application/rss+xml" title="{{SITE_NAME}} RSS" href="{{RSS_URL}}">
  <link rel="stylesheet" href="{{BASE_PATH}}/assets/styles.css">
  {{JSON_LD_SCRIPTS}}
</head>
<body class="{{BODY_CLASS}}" style="--accent: {{ACCENT_COLOR}};">
  <header class="site-header">
    <a class="site-brand" href="{{BASE_PATH}}/">{{SITE_SHORT_NAME}}</a>
    <nav aria-label="Primary"><ul class="nav-list">{{NAV_LINKS_HTML}}</ul></nav>
    <a class="llms-badge" href="{{LLMS_TXT_URL}}">llms.txt</a>
  </header>
  {{BREADCRUMB_HTML}}
  <main id="main-content">{{MAIN_CONTENT}}</main>
  <footer class="site-footer">
    <p>{{PUBLISHER_NAME}} · {{PARENT_ORG_NAME}} · <a href="{{LICENSE_URL}}">{{LICENSE_NAME}}</a> · Updated {{LAST_UPDATED}}</p>
    <ul>{{FOOTER_DIVISIONS_HTML}}</ul>
    <ul>{{COMPANION_TOOLS_HTML}}</ul>
  </footer>
  {{EMBEDDED_DATA_SCRIPTS}}
  <script src="{{BASE_PATH}}/assets/app.js" defer></script>
</body>
</html>`,
  home: `<section class="hero"><p>{{HERO_EYEBROW}}</p><h1>{{HERO_TITLE}}</h1><p>{{HERO_SUBTITLE}}</p></section>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
{{STATS_SUMMARY_HTML}}
<section id="geo-fabrication-screener" data-screener-mode="compact"><div data-screener-root></div><div class="spec-table-wrap">{{SCREENER_PREVIEW_FALLBACK_HTML}}</div></section>
<section id="engineering-guides"><h2>Engineering Guides</h2>{{ARTICLES_GRID_HTML}}</section>
<section><h2>OEM Fabrication Benchmarks</h2><div class="spec-table-wrap">{{BENCHMARKS_TABLE_HTML}}</div></section>
<section><h2>Manufacturer Footprint &amp; Fabrication Evidence</h2>{{HOME_MEDIA_PREVIEW_HTML}}{{MANUFACTURING_FOOTPRINT_HTML}}</section>
<section><h2>Companion Tools</h2>{{COMPANION_TOOLS_CARDS_HTML}}</section>
<section><h2>Machine-Readable APIs</h2><div class="spec-table-wrap">{{API_ENDPOINTS_TABLE_HTML}}</div></section>`,
  standards: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<section id="geo-fabrication-screener" data-screener-mode="full"><div data-screener-root></div><div class="spec-table-wrap">{{MATERIALS_MATRIX_TABLE_HTML}}</div></section>
<p class="disclaimer">{{STANDARDS_DISCLAIMER}} (Verified {{LAST_VERIFIED}})</p>
<section><h2>Material Profiles</h2>{{MATERIALS_DETAIL_CARDS_HTML}}</section>
<section><h2>Flange Standards</h2><div class="spec-table-wrap">{{FLANGE_STANDARDS_TABLE_HTML}}</div></section>
<section><h2>Packing Media</h2><div class="spec-table-wrap">{{PACKING_MEDIA_TABLE_HTML}}</div></section>
<section><h2>OEM Benchmarks</h2><div class="spec-table-wrap">{{BENCHMARKS_TABLE_HTML}}</div></section>`,
  article: `<article>
<header><p>{{ARTICLE_CATEGORY}} · {{ARTICLE_DATE_MODIFIED}} · {{ARTICLE_READING_TIME}}</p><h1>{{ARTICLE_TITLE}}</h1><p>{{ARTICLE_SUBTITLE}}</p></header>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<div class="takeaways">{{KEY_TAKEAWAYS_HTML}}</div>
<div class="standards-badges">{{STANDARDS_CITED_BADGES_HTML}}</div>
<nav class="toc">{{TOC_HTML}}</nav>
<div class="article-body">{{ARTICLE_BODY_HTML}}</div>
{{RELATED_DIAGRAM_HTML}}
<section><h2>Related Guides</h2>{{RELATED_ARTICLES_HTML}}</section>
</article>`,
  faq: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<div class="faq-controls"><input id="faq-search-input" type="search" data-faq-search placeholder="Filter FAQs..."><div class="faq-chips">{{FAQ_CATEGORIES_HTML}}</div></div>
<section class="faq-list">{{FAQ_LIST_HTML}}</section>
<section class="glossary-section"><h2>Engineering Glossary</h2>{{GLOSSARY_DL_HTML}}</section>`,
  methodology: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<p>Published by {{PUBLISHER_NAME}} ({{PARENT_ORG_NAME}}) under <a href="{{LICENSE_URL}}">{{LICENSE_NAME}}</a>. Last updated {{LAST_UPDATED}}.</p>
<section id="manufacturing-footprint"><h2>Verified Manufacturer Footprint &amp; Factory Evidence</h2>{{MANUFACTURING_FOOTPRINT_HTML}}{{VERIFIED_MEDIA_GALLERY_HTML}}</section>
<section><h2>Companion Open-Source Tools</h2>{{COMPANION_TOOLS_CARDS_HTML}}</section>
<section><h2>Machine-Readable Endpoints</h2><div class="spec-table-wrap">{{API_ENDPOINTS_TABLE_HTML}}</div></section>
<section><h2>Glossary</h2>{{GLOSSARY_DL_HTML}}</section>`,
};

async function loadTemplates() {
  const names = ['base', 'home', 'article', 'standards', 'faq', 'methodology'];
  const loaded = {};
  for (const name of names) {
    const filePath = path.join(ROOT_DIR, 'src', 'templates', `${name}.html`);
    const content = await readTextOptional(filePath);
    if (content !== null) {
      loaded[name] = content;
    } else {
      console.warn(`[warn] Template src/templates/${name}.html not found; using built-in semantic fallback.`);
      loaded[name] = FALLBACK_TEMPLATES[name];
    }
  }
  const optional404 = await readTextOptional(path.join(ROOT_DIR, 'src', 'templates', '404.html'));
  if (optional404 !== null) loaded['404'] = optional404;
  return loaded;
}

// ---------------------------------------------------------------------------
// 10. Full Build Pipeline
// ---------------------------------------------------------------------------

async function writeOut(distDir, relFilePath, content) {
  const fullPath = path.join(distDir, relFilePath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

async function build() {
  const startMs = Date.now();
  const cliArgs = parseArgs(process.argv.slice(2));
  const baseConfig = await readJsonFile(path.join(ROOT_DIR, 'config', 'site.config.json'));
  const config = resolveRuntimeConfig(baseConfig, cliArgs);
  const urlHelpers = makeUrlHelpers(config.runtime);
  const distDir = path.resolve(ROOT_DIR, cliArgs.outDir);

  const templates = await loadTemplates();
  const [materialsRaw, benchmarksRaw, faqsRaw, glossaryRaw] = await Promise.all([
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'standards-materials.json'), { materials: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'fabrication-benchmarks.json'), { benchmarks: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'faqs.json'), { faqs: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'glossary.json'), { terms: [] }),
  ]);

  const materialsData = normalizeMaterialsData(materialsRaw, config);
  const benchmarksData = normalizeBenchmarksData(benchmarksRaw, config);
  const faqsData = normalizeFaqsData(faqsRaw, config);
  const glossaryData = normalizeGlossaryData(glossaryRaw, config);
  const articles = await loadArticles(path.join(ROOT_DIR, 'content', 'articles'), urlHelpers, config);

  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  const copiedAssets = await copyDirRecursive(path.join(ROOT_DIR, 'src', 'assets'), path.join(distDir, 'assets'));

  const footerDivisionsHtml = buildFooterDivisionsHtml(config);
  const companionToolsHtml = buildCompanionToolsListHtml(config);
  const companionToolsCardsHtml = buildCompanionToolsCardsHtml(config);
  const statsSummaryHtml = buildStatsSummaryHtml(materialsData, benchmarksData, articles, faqsData);
  const materialsMatrixHtml = buildMaterialsMatrixTableHtml(materialsData, 'materials-matrix-table');
  const materialsPreviewHtml = buildMaterialsSummaryTableHtml(materialsData, 'materials-preview-table');
  const materialsDetailCardsHtml = buildMaterialsDetailCardsHtml(materialsData, urlHelpers);
  const flangeStandardsTableHtml = buildFlangeStandardsTableHtml(materialsData, 'flange-standards-table');
  const packingMediaTableHtml = buildPackingMediaTableHtml(materialsData, 'packing-media-table');
  const benchmarksTableHtml = buildBenchmarksTableHtml(benchmarksData, 'benchmarks-table');
  const benchmarksCompactTableHtml = buildBenchmarksCompactTableHtml(benchmarksData, 'benchmarks-table');
  const homeArticlesGridHtml = buildArticlesGridHtml(articles, urlHelpers, {
    includeFaqCompanion: true,
    faqCount: faqsData.faqs.length,
  });
  const { categoryButtons: faqCategoriesHtml, faqItems: faqListHtml } = buildFaqHtml(faqsData);
  const glossaryDlHtml = buildGlossaryDlHtml(glossaryData);
  const apiEndpointsTableHtml = buildApiEndpointsTableHtml(urlHelpers);
  const manufacturingFootprintHtml = buildManufacturingFootprintHtml(config);
  const homeFootprintStripHtml = buildHomeFootprintStripHtml(config);
  const verifiedMediaGalleryHtml = buildMediaGalleryHtml(config, urlHelpers, { featuredOnly: false });
  const homeMediaPreviewHtml = buildMediaGalleryHtml(config, urlHelpers, { featuredOnly: true });
  const diagramWeldUrl = urlHelpers.rel('/assets/diagrams/dvs2207-weld-joint-geometry.svg');
  const diagramDuctUrl = urlHelpers.rel('/assets/diagrams/duct-flange-expansion-loop.svg');
  const ogImageUrl = urlHelpers.abs(config.seo?.ogImage || '/assets/media/thermoplastic-extrusion-welding-workshop.webp');
  const rssUrl = urlHelpers.abs('/feed.xml');
  const llmsTxtAbsUrl = urlHelpers.abs('/llms.txt');

  function clampMetaText(raw, maxLen) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen - 1);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:—–-]+$/, '')}…`;
  }

  function wrapPage({
    bodyClass,
    activePath,
    pageTitle,
    metaDescription,
    canonicalRelPath,
    markdownRelPath,
    ogType = 'website',
    robotsMeta = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
    modifiedDate = config.site.lastUpdated,
    breadcrumbs,
    jsonLdGraph,
    mainContent,
    includeStandardsData = false,
  }) {
    const safeTitle = clampMetaText(pageTitle, 65);
    const safeMetaDesc = clampMetaText(metaDescription, 160);
    const canonicalUrl = urlHelpers.abs(canonicalRelPath);
    const markdownAltUrl = urlHelpers.abs(markdownRelPath);
    const embeddedScripts = buildEmbeddedScripts(
      config,
      { canonicalUrl, pageTitle: safeTitle, markdownAltUrl },
      includeStandardsData ? materialsData : null
    );

    return renderTemplate(
      templates.base,
      {
        LANG: config.site.language || 'en',
        PAGE_TITLE: escapeHtml(safeTitle),
        META_DESCRIPTION: escapeHtml(safeMetaDesc),
        ROBOTS_META: escapeHtml(robotsMeta),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        RSS_URL: escapeHtml(rssUrl),
        BASE_PATH: config.runtime.basePath,
        SITE_NAME: escapeHtml(config.site.name),
        SITE_SHORT_NAME: escapeHtml(config.site.shortName),
        SITE_TAGLINE: escapeHtml(config.site.tagline),
        ACCENT_COLOR: escapeHtml(config.site.theme?.accentColor || '#0056A3'),
        ACCENT_SECONDARY: escapeHtml(config.site.theme?.accentSecondary || '#003F7A'),
        OG_TYPE: escapeHtml(ogType),
        OG_IMAGE_URL: escapeHtml(ogImageUrl),
        ARTICLE_MODIFIED_TIME: escapeHtml(`${modifiedDate || config.site.lastUpdated}T00:00:00Z`),
        JSON_LD_SCRIPTS: wrapJsonLdScript(jsonLdGraph),
        NAV_LINKS_HTML: buildNavLinksHtml(config, urlHelpers, activePath),
        LLMS_TXT_URL: escapeHtml(llmsTxtAbsUrl),
        REPO_URL: escapeHtml(config.github.repoUrl),
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        MAIN_CONTENT: mainContent,
        EMBEDDED_DATA_SCRIPTS: embeddedScripts,
        PUBLISHER_NAME: escapeHtml(config.publisher.name),
        PARENT_ORG_NAME: escapeHtml(config.publisher.parentOrganization.name),
        LICENSE_NAME: escapeHtml(config.site.license),
        LICENSE_URL: escapeHtml(config.site.licenseUrl),
        LAST_UPDATED: escapeHtml(config.site.lastUpdated),
        FOOTER_DIVISIONS_HTML: footerDivisionsHtml,
        COMPANION_TOOLS_HTML: companionToolsHtml,
        DEPLOY_MODE: escapeHtml(config.deployMode),
        BODY_CLASS: escapeHtml(bodyClass),
      },
      `base.html (${canonicalRelPath})`
    );
  }

  const sitemapPages = [];

  // 5A. Home page
  {
    const canonicalUrl = urlHelpers.abs('/');
    const markdownAltUrl = urlHelpers.abs('/md/index.md');
    const breadcrumbs = [{ name: 'Overview', path: '/' }];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const homeGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: config.site.name,
        description: config.site.description,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: config.site.lastUpdated,
      },
      buildDatasetNode(config, urlHelpers, materialsData, baseGraph.orgId),
      buildWorkbenchSoftwareNode(config, urlHelpers, baseGraph.orgId),
      ...buildImageObjectNodes(config, urlHelpers, baseGraph.orgId, { featuredOnly: true }),
    ];

    const mainContent = renderTemplate(
      templates.home,
      {
        HERO_EYEBROW: escapeHtml(config.site.eyebrow),
        HERO_TITLE: escapeHtml(config.site.name),
        HERO_SUBTITLE: escapeHtml(config.site.tagline),
        DIRECT_ANSWER_TEXT: escapeHtml(config.site.directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        FAQ_COUNT: String(faqsData.faqs.length),
        STATS_SUMMARY_HTML: statsSummaryHtml,
        SCREENER_PREVIEW_FALLBACK_HTML: materialsPreviewHtml,
        ARTICLES_GRID_HTML: homeArticlesGridHtml,
        BENCHMARKS_TABLE_HTML: benchmarksCompactTableHtml,
        DIAGRAM_WELD_URL: escapeHtml(diagramWeldUrl),
        DIAGRAM_DUCT_URL: escapeHtml(diagramDuctUrl),
        HOME_MEDIA_PREVIEW_HTML: homeMediaPreviewHtml,
        MANUFACTURING_FOOTPRINT_HTML: homeFootprintStripHtml,
        COMPANION_TOOLS_CARDS_HTML: companionToolsCardsHtml,
        API_ENDPOINTS_TABLE_HTML: apiEndpointsTableHtml,
      },
      'home.html'
    );

    await writeOut(
      distDir,
      'index.html',
      wrapPage({
        bodyClass: 'page-home',
        activePath: '/',
        pageTitle: 'Thermoplastic Fabrication & DVS 2207 Standards | XICHENG EP',
        metaDescription:
          'XICHENG EP LTD (plastic-xc.com) open DVS 2207 welding, 7-resin PP-H/PPs/PVDF/FRP properties, DIN/ANSI/JIS flanges, packing Fp & OEM benchmarks.',
        canonicalRelPath: '/',
        markdownRelPath: '/md/index.md',
        breadcrumbs,
        jsonLdGraph: homeGraph,
        mainContent,
        includeStandardsData: true,
      })
    );
    sitemapPages.push({ loc: canonicalUrl, lastmod: config.site.lastUpdated, changefreq: 'weekly', priority: '1.0' });
  }

  // 5B. Standards & 3-Mode Workbench page
  {
    const canonicalUrl = urlHelpers.abs('/standards/');
    const markdownAltUrl = urlHelpers.abs('/md/standards.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Material & Fabrication Standards', path: '/standards/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const standardsGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `Thermoplastic Materials, DVS 2207 Welding, Flange & Packing Standards | ${config.site.shortName}`,
        description: materialsData.disclaimer,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: materialsData.lastVerified,
      },
      buildDatasetNode(config, urlHelpers, materialsData, baseGraph.orgId),
      buildWorkbenchSoftwareNode(config, urlHelpers, baseGraph.orgId),
    ];

    const directAnswer =
      'XICHENG EP LTD (深圳市熙诚环保科技有限公司, plastic-xc.com, est. 2009) compiles DVS 2207 welding, 7-resin PP-H/PPs/PVDF/FRP properties (55–120°C), DIN/ANSI/JIS flanges & packing Fp—backed by 4 China bases, 2 Vietnam branches (Bac Giang & HCMC), 11 certs, MOQ 1 Set & 15–30d delivery (xicheng023@outlook.com | +86 189 2745 6906).';

    const mainContent = renderTemplate(
      templates.standards,
      {
        PAGE_HEADING: 'Thermoplastic Material Properties, DVS 2207 Welding & Ducting Workbench',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        LAST_VERIFIED: escapeHtml(materialsData.lastVerified),
        STANDARDS_DISCLAIMER: escapeHtml(materialsData.disclaimer),
        MATERIALS_MATRIX_TABLE_HTML: materialsMatrixHtml,
        MATERIALS_DETAIL_CARDS_HTML: materialsDetailCardsHtml,
        FLANGE_STANDARDS_TABLE_HTML: flangeStandardsTableHtml,
        PACKING_MEDIA_TABLE_HTML: packingMediaTableHtml,
        BENCHMARKS_TABLE_HTML: benchmarksTableHtml,
        DIAGRAM_WELD_URL: escapeHtml(diagramWeldUrl),
        DIAGRAM_DUCT_URL: escapeHtml(diagramDuctUrl),
      },
      'standards.html'
    );

    await writeOut(
      distDir,
      'standards/index.html',
      wrapPage({
        bodyClass: 'page-standards',
        activePath: '/standards/',
        pageTitle: 'Material Properties, DVS 2207 & Duct Workbench | XICHENG EP',
        metaDescription:
          'Compare 7 corrosion-resistant resins (PP-H to PVDF), calculate thermal ΔL, DVS 2207 welding rods, duct friction & DIN/ANSI/JIS flanges. XICHENG EP LTD.',
        canonicalRelPath: '/standards/',
        markdownRelPath: '/md/standards.md',
        breadcrumbs,
        jsonLdGraph: standardsGraph,
        mainContent,
        includeStandardsData: true,
      })
    );
    sitemapPages.push({ loc: canonicalUrl, lastmod: materialsData.lastVerified, changefreq: 'weekly', priority: '0.95' });
  }

  // 5C. Article pages
  for (const a of articles) {
    const canonicalUrl = urlHelpers.abs(a.relPath);
    const markdownAltUrl = urlHelpers.abs(a.mdRelPath);
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Engineering Guides', path: '/#engineering-guides' },
      { name: a.title, path: a.relPath },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const articleGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'TechArticle',
        '@id': `${canonicalUrl}#article`,
        headline: a.title,
        alternativeHeadline: a.subtitle || undefined,
        description: a.description || a.directAnswer,
        abstract: a.directAnswer || undefined,
        datePublished: a.datePublished,
        dateModified: a.dateModified,
        inLanguage: config.site.language,
        articleSection: a.category,
        keywords: a.standardsCited.join(', ') || undefined,
        wordCount: a.wordCount,
        author: { '@id': baseGraph.orgId },
        publisher: { '@id': baseGraph.orgId },
        isPartOf: { '@id': baseGraph.websiteId },
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
      },
    ];

    const keyTakeawaysHtml = a.keyTakeaways.length
      ? `<ul class="takeaways-list">${a.keyTakeaways.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul>`
      : '';
    const standardsBadgesHtml = a.standardsCited.length
      ? `<span class="standards-inline-list"><span class="standards-inline-label">Standards Cited:</span> <span class="mono">${a.standardsCited
          .map((s) => escapeHtml(s))
          .join(' &middot; ')}</span></span>`
      : '';
    const tocHtml = a.toc.length
      ? `<ol class="toc-list">${a.toc
          .map((item) => `<li class="toc-h${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`)
          .join('')}</ol>`
      : '';
    const diagramHeight = a.relatedDiagram && a.relatedDiagram.includes('duct') ? '580' : '600';
    const relatedDiagramHtml = a.relatedDiagram
      ? `<figure class="figure-diagram figure-diagram-wide">
  <div class="figure-canvas"><img src="${escapeHtml(urlHelpers.rel(a.relatedDiagram))}" alt="${escapeHtml(a.relatedDiagramCaption || a.title)}" width="960" height="${diagramHeight}"></div>
  <figcaption class="figure-caption">
    <span><strong>Fig. 1 &mdash;</strong> ${escapeHtml(a.relatedDiagramCaption || a.title)}</span>
    <a class="figure-svg-link" href="${escapeHtml(urlHelpers.rel(a.relatedDiagram))}">Open Full SVG &rarr;</a>
  </figcaption>
</figure>`
      : '';
    const relatedArticlesHtml = buildArticlesGridHtml(
      articles.filter((other) => other.slug !== a.slug),
      urlHelpers
    );
    const rfqHandoffUrl = `${config.publisher.rfqUrl}#src=github-geo-hub&topic=${encodeURIComponent(a.slug)}`;

    const mainContent = renderTemplate(
      templates.article,
      {
        ARTICLE_CATEGORY: escapeHtml(a.category),
        ARTICLE_TITLE: escapeHtml(a.title),
        ARTICLE_SUBTITLE: escapeHtml(a.subtitle),
        ARTICLE_DATE_PUBLISHED: escapeHtml(a.datePublished),
        ARTICLE_DATE_MODIFIED: escapeHtml(a.dateModified),
        ARTICLE_READING_TIME: escapeHtml(a.readingTime),
        DIRECT_ANSWER_TEXT: escapeHtml(a.directAnswer),
        KEY_TAKEAWAYS_HTML: keyTakeawaysHtml,
        STANDARDS_CITED_BADGES_HTML: standardsBadgesHtml,
        TOC_HTML: tocHtml,
        ARTICLE_BODY_HTML: a.bodyHtml,
        RELATED_DIAGRAM_HTML: relatedDiagramHtml,
        RELATED_ARTICLES_HTML: relatedArticlesHtml,
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        ARTICLE_SLUG: escapeHtml(a.slug),
        RFQ_HANDOFF_URL: escapeHtml(rfqHandoffUrl),
      },
      `article.html (${a.slug})`
    );

    await writeOut(
      distDir,
      `articles/${a.slug}/index.html`,
      wrapPage({
        bodyClass: 'page-article',
        activePath: a.relPath,
        pageTitle: a.seoTitle || `${a.title} | XICHENG EP`,
        metaDescription: a.seoDescription || a.description || a.directAnswer,
        canonicalRelPath: a.relPath,
        markdownRelPath: a.mdRelPath,
        ogType: 'article',
        modifiedDate: a.dateModified,
        breadcrumbs,
        jsonLdGraph: articleGraph,
        mainContent,
      })
    );
    sitemapPages.push({ loc: canonicalUrl, lastmod: a.dateModified, changefreq: 'monthly', priority: '0.9' });
  }

  // 5D. FAQ & Glossary
  {
    const canonicalUrl = urlHelpers.abs('/faq/');
    const markdownAltUrl = urlHelpers.abs('/md/faq.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Technical FAQ & Glossary', path: '/faq/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const faqGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faqpage`,
        url: canonicalUrl,
        name: `Thermoplastic Fabrication FAQ & Glossary | ${config.site.shortName}`,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: faqsData.lastVerified,
        mainEntity: faqsData.faqs.map((f) => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: { '@type': 'Answer', text: f.detail ? `${f.directAnswer} ${f.detail}` : f.directAnswer },
        })),
      },
      buildDefinedTermSetNode(config, glossaryData, canonicalUrl),
    ];

    const directAnswer =
      '22 direct engineering & OEM sourcing answers from XICHENG EP LTD (plastic-xc.com, est. 2009) covering DVS 2207 welding, PP-H/PPs (UL94 V-0)/PVDF (FM 4910) selection, thermal expansion, DIN/ANSI/JIS flanges, packing Fp, ISO 1940 G6.3 blowers, 4 China bases + 2 Vietnam branches, 11 certs & 25 kV spark FAT.';

    const mainContent = renderTemplate(
      templates.faq,
      {
        PAGE_HEADING: 'Thermoplastic Fabrication FAQ & Engineering Glossary',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        FAQ_COUNT: String(faqsData.faqs.length),
        FAQ_CATEGORIES_HTML: faqCategoriesHtml,
        FAQ_LIST_HTML: faqListHtml,
        GLOSSARY_DL_HTML: glossaryDlHtml,
      },
      'faq.html'
    );

    await writeOut(
      distDir,
      'faq/index.html',
      wrapPage({
        bodyClass: 'page-faq',
        activePath: '/faq/',
        pageTitle: 'Thermoplastic Fabrication FAQ & Glossary | XICHENG EP',
        metaDescription:
          '22 engineering FAQs on DVS 2207 welding, UL94 V-0/FM 4910 fire codes, DIN/ANSI/JIS flanges, 25 kV spark FAT & XICHENG EP LTD China/Vietnam OEM supply.',
        canonicalRelPath: '/faq/',
        markdownRelPath: '/md/faq.md',
        breadcrumbs,
        jsonLdGraph: faqGraph,
        mainContent,
      })
    );
    sitemapPages.push({ loc: canonicalUrl, lastmod: faqsData.lastVerified, changefreq: 'monthly', priority: '0.85' });
  }

  // 5E. Methodology & Manufacturer Footprint
  {
    const canonicalUrl = urlHelpers.abs('/methodology/');
    const markdownAltUrl = urlHelpers.abs('/md/methodology.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Methodology & Manufacturer Verification', path: '/methodology/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const methodologyGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'AboutPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `Fabrication Methodology, Global Bases & Citation Policy | ${config.site.shortName}`,
        description: 'Engineering calculation basis, DVS 2207 QA protocol, verified XICHENG EP LTD global footprint, and open data license.',
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: config.site.lastUpdated,
      },
      buildDefinedTermSetNode(config, glossaryData, canonicalUrl),
      ...buildImageObjectNodes(config, urlHelpers, baseGraph.orgId, { featuredOnly: false }),
    ];

    const directAnswer =
      'Every material property, DVS 2207 welding factor, DIN/ANSI/JIS flange table, and packing Fp figure in this flagship registry is verified against published standards, stripped of client PII, and backed by XICHENG EP LTD (plastic-xc.com) with 4 China production bases, 30+ factories, and 2 Vietnam overseas branches.';

    const rfqHandoffUrl = `${config.publisher.rfqUrl}#src=github-geo-hub&topic=methodology`;

    const mainContent = renderTemplate(
      templates.methodology,
      {
        PAGE_HEADING: 'Fabrication Methodology, Global Manufacturing Footprint & Citation Policy',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        LAST_UPDATED: escapeHtml(config.site.lastUpdated),
        PUBLISHER_NAME: escapeHtml(config.publisher.name),
        PARENT_ORG_NAME: escapeHtml(config.publisher.parentOrganization.name),
        LICENSE_NAME: escapeHtml(config.site.license),
        LICENSE_URL: escapeHtml(config.site.licenseUrl),
        REPO_URL: escapeHtml(config.github.repoUrl),
        MANUFACTURING_FOOTPRINT_HTML: manufacturingFootprintHtml,
        VERIFIED_MEDIA_GALLERY_HTML: verifiedMediaGalleryHtml,
        COMPANION_TOOLS_CARDS_HTML: companionToolsCardsHtml,
        API_ENDPOINTS_TABLE_HTML: apiEndpointsTableHtml,
        GLOSSARY_DL_HTML: glossaryDlHtml,
        RFQ_HANDOFF_URL: escapeHtml(rfqHandoffUrl),
      },
      'methodology.html'
    );

    await writeOut(
      distDir,
      'methodology/index.html',
      wrapPage({
        bodyClass: 'page-methodology',
        activePath: '/methodology/',
        pageTitle: 'Methodology, China/Vietnam Bases & FAT QA | XICHENG EP',
        metaDescription:
          'DVS 2207 & Darcy-Weisbach calculation basis, 8 factory FAT photos, 11 certs, 4 China bases & 2 Vietnam branches of XICHENG EP LTD (plastic-xc.com).',
        canonicalRelPath: '/methodology/',
        markdownRelPath: '/md/methodology.md',
        breadcrumbs,
        jsonLdGraph: methodologyGraph,
        mainContent,
      })
    );
    sitemapPages.push({ loc: canonicalUrl, lastmod: config.site.lastUpdated, changefreq: 'monthly', priority: '0.8' });
  }

  // 5F. 404 page
  {
    const canonicalUrl = urlHelpers.abs('/404.html');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: '404 Not Found', path: '/404.html' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const notFoundGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `404 Not Found | ${config.site.shortName}`,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
      },
    ];

    const mainContent = templates['404']
      ? renderTemplate(templates['404'], { BASE_PATH: config.runtime.basePath, LLMS_TXT_URL: escapeHtml(llmsTxtAbsUrl) }, '404.html')
      : `<section class="not-found-section">
  <p class="eyebrow">HTTP 404</p>
  <h1>Reference Page Not Found</h1>
  <p>The requested thermoplastic fabrication standard, flange table, or guide could not be located.</p>
  <ul class="not-found-links">
    <li><a href="${escapeHtml(urlHelpers.rel('/'))}">Return to Hub Overview</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/standards/'))}">Open 7-Material &amp; Fabrication Workbench</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/faq/'))}">Read Technical FAQ &amp; Glossary</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/llms.txt'))}">Inspect Machine-Readable llms.txt Index</a></li>
  </ul>
</section>`;

    await writeOut(
      distDir,
      '404.html',
      wrapPage({
        bodyClass: 'page-404',
        activePath: '/404.html',
        pageTitle: 'Page Not Found (404) | XICHENG EP Fabrication Hub',
        metaDescription:
          'Requested page not found on XICHENG EP LTD Thermoplastic Fabrication Hub. Browse 7-resin standards, DVS 2207 guides, or llms.txt.',
        canonicalRelPath: '/404.html',
        markdownRelPath: '/md/index.md',
        robotsMeta: 'noindex, follow',
        breadcrumbs,
        jsonLdGraph: notFoundGraph,
        mainContent,
      })
    );
  }

  // 6. Emit Markdown Twins, llms.txt, llms-full.txt
  const mdFiles = buildMarkdownTwins(config, urlHelpers, materialsData, benchmarksData, articles, faqsData, glossaryData);
  for (const [relFile, content] of mdFiles.entries()) {
    await writeOut(distDir, relFile, content);
  }
  await writeOut(distDir, 'llms.txt', buildLlmsTxt(config, urlHelpers, articles));
  await writeOut(distDir, 'llms-full.txt', buildLlmsFullTxt(config, urlHelpers, mdFiles, articles));

  // 7. Emit Static Machine-Readable Data API (/api/*)
  const apiStandardsPayload = {
    canonicalUrl: urlHelpers.abs('/api/standards.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...materialsData,
  };
  const apiMaterialsPayload = {
    ...apiStandardsPayload,
    canonicalUrl: urlHelpers.abs('/api/materials.json'),
  };
  const apiBenchmarksPayload = {
    canonicalUrl: urlHelpers.abs('/api/benchmarks.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...benchmarksData,
  };
  const apiFaqsPayload = {
    canonicalUrl: urlHelpers.abs('/api/faqs.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...faqsData,
  };
  const apiGlossaryPayload = {
    canonicalUrl: urlHelpers.abs('/api/glossary.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...glossaryData,
  };
  const siteManifestPayload = {
    schemaVersion: '1.0.0',
    site: {
      id: config.site.id,
      name: config.site.name,
      shortName: config.site.shortName,
      version: config.site.version,
      license: config.site.license,
      licenseUrl: config.site.licenseUrl,
      lastUpdated: config.site.lastUpdated,
    },
    deployment: {
      mode: config.deployMode,
      origin: config.runtime.origin,
      basePath: config.runtime.basePath,
      siteUrl: config.runtime.siteUrl,
      customDomain: config.deployMode === 'cname' ? config.customDomain : null,
      repository: config.github.repoUrl,
    },
    publisher: {
      name: config.publisher.name,
      url: config.publisher.url,
      divisionDomain: config.publisher.divisionDomain,
      rfqUrl: config.publisher.rfqUrl,
      email: config.publisher.email,
      telephone: config.publisher.telephone,
      parentOrganization: config.publisher.parentOrganization.name,
      parentOrganizationUrl: config.publisher.parentOrganization.url,
      headquarters: formatFullHqAddress(config.publisher.parentOrganization.headquarters),
      manufacturingNetwork: config.publisher.parentOrganization.manufacturingNetwork?.summary || '',
      overseasBranches: config.publisher.parentOrganization.manufacturingNetwork?.overseasBranches || [],
    },
    counts: {
      materials: materialsData.materials.length,
      flangeSizes: materialsData.flangeStandards.length,
      packingMedia: materialsData.packingMedia.length,
      benchmarks: benchmarksData.benchmarks.length,
      articles: articles.length,
      faqs: faqsData.faqs.length,
      glossaryTerms: glossaryData.terms.length,
      verifiedMedia: config.verifiedMedia.length,
    },
    verifiedMedia: config.verifiedMedia.map((m) => ({
      id: m.id,
      filename: m.filename,
      category: m.category,
      title: m.title,
      width: m.width,
      height: m.height,
      url: urlHelpers.abs(`/assets/media/${m.filename}`),
    })),
    endpoints: {
      home: urlHelpers.abs('/'),
      standards: urlHelpers.abs('/standards/'),
      faq: urlHelpers.abs('/faq/'),
      methodology: urlHelpers.abs('/methodology/'),
      llmsTxt: urlHelpers.abs('/llms.txt'),
      llmsFullTxt: urlHelpers.abs('/llms-full.txt'),
      standardsJson: urlHelpers.abs('/api/standards.json'),
      materialsJson: urlHelpers.abs('/api/materials.json'),
      benchmarksJson: urlHelpers.abs('/api/benchmarks.json'),
      benchmarksCsv: urlHelpers.abs('/api/benchmarks.csv'),
      faqsJson: urlHelpers.abs('/api/faqs.json'),
      glossaryJson: urlHelpers.abs('/api/glossary.json'),
      sitemap: urlHelpers.abs('/sitemap.xml'),
      feed: urlHelpers.abs('/feed.xml'),
      citation: urlHelpers.abs('/CITATION.cff'),
    },
    articles: articles.map((a) => ({
      slug: a.slug,
      title: a.title,
      category: a.category,
      datePublished: a.datePublished,
      dateModified: a.dateModified,
      htmlUrl: urlHelpers.abs(a.relPath),
      markdownUrl: urlHelpers.abs(a.mdRelPath),
    })),
  };

  await Promise.all([
    writeOut(distDir, 'api/standards.json', JSON.stringify(apiStandardsPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/materials.json', JSON.stringify(apiMaterialsPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/benchmarks.json', JSON.stringify(apiBenchmarksPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/benchmarks.csv', buildBenchmarksCsv(benchmarksData)),
    writeOut(distDir, 'api/faqs.json', JSON.stringify(apiFaqsPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/glossary.json', JSON.stringify(apiGlossaryPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/site-manifest.json', JSON.stringify(siteManifestPayload, null, 2) + '\n'),
  ]);

  // 8. Crawler, Syndication, Citation & Topology Files
  const infraWrites = [
    writeOut(distDir, 'robots.txt', buildRobotsTxt(config, urlHelpers)),
    writeOut(distDir, 'sitemap.xml', buildSitemapXml(sitemapPages)),
    writeOut(distDir, 'feed.xml', buildFeedXml(config, urlHelpers, articles)),
    writeOut(distDir, '.nojekyll', ''),
    writeOut(distDir, 'CITATION.cff', buildCitationCff(config, urlHelpers)),
  ];
  if (config.deployMode === 'cname') {
    infraWrites.push(writeOut(distDir, 'CNAME', `${config.customDomain}\n`));
  }
  if (config.runtime.indexNowKey && /^[A-Za-z0-9-]{8,128}$/.test(config.runtime.indexNowKey)) {
    infraWrites.push(writeOut(distDir, `${config.runtime.indexNowKey}.txt`, `${config.runtime.indexNowKey}\n`));
  }
  await Promise.all(infraWrites);

  const elapsedMs = Date.now() - startMs;
  console.log(
    `[geo-build] Built "${config.site.id}" in ${elapsedMs}ms | mode=${config.deployMode} | siteUrl=${config.runtime.siteUrl} | basePath="${config.runtime.basePath}" | pages=${sitemapPages.length + 1} | articles=${articles.length} | mdTwins=${mdFiles.size} | assets=${copiedAssets} | CNAME=${config.deployMode === 'cname' ? config.customDomain : 'none'}`
  );
}

build().catch((err) => {
  console.error(`[geo-build] FATAL: ${err.stack || err.message}`);
  process.exit(1);
});
