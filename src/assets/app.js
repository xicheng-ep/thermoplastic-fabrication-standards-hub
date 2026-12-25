/**
 * hub-plastic-xc — Zero-Backend 3-Mode Thermoplastic Fabrication & Duct Workbench
 * Pure vanilla ES6+ (zero external frameworks, zero CDNs, zero backend calls).
 *
 * Modules:
 *  1. Interactive 3-Mode Thermoplastic Fabrication & Duct Engineering Workbench
 *     - Mounts into #geo-fabrication-screener (fallback #geo-compliance-screener)
 *       inside [data-screener-root], keeping static HTML fallback tables intact.
 *     - Reads #geo-standards-data & #geo-site-config (fallback fetch: ${basePath}/api/standards.json)
 *     - Mode 1 (sheet): Sheet Weight (kg/lb), Linear Thermal Expansion ΔL = L × α × ΔT (mm/in),
 *       expansion-joint spacing, flame rating (UL94 V-0 / FM 4910 / ATEX PPs-el), thermal safety
 *       red flags (>60°C PP / >80°C PP-H / >55°C PVC-U), and ISO/TR 10358 chemical-compatibility guidance.
 *     - Mode 2 (weld): DVS 2207 Welding & Rod Consumption Estimator (60° Single-V, Double-V / X-Groove,
 *       Fillet a >= 0.7s, incl. 15% waste allowance), extrusion vs hot-gas selection, temp bands,
 *       and 25 kV spark-test QA checklist (with PPs-el conductive exception).
 *     - Mode 3 (duct): PP/PVC Duct Velocity (m/s, FPM), Darcy-Weisbach Friction Loss (Pa/m, mm WC/m,
 *       total Pa), DIN PN10 / ANSI 150 / JIS 10K flange lookup, velocity red flags (<7 m/s mist
 *       settling vs >16 m/s high noise/dP), and 40HQ container nesting / >DN2200 split flag.
 *     - Zero-login exports (Markdown copy, CSV download, JSON download, shareable #hash URL)
 *     - Clean #hash outbound handoff CTA to https://plastic-xc.com/contact-us/ (zero ?query params)
 *  2. Instant multi-token table filter for [data-table-filter]
 *  3. One-click academic/engineering citation copy for [data-copy-citation]
 *  4. Accessible FAQ search & category filter on /faq/
 *  5. Optional A4 print helper ([data-print-page])
 */
(() => {
  "use strict";

  const LB_PER_KG = 2.20462262;
  const MM_PER_INCH = 25.4;
  const CFM_PER_M3H = 0.588577779;
  const M3H_PER_CFM = 1.699010796;
  const FPM_PER_MS = 196.850394;
  const PA_PER_MMWC = 9.80665;
  const PA_PER_INWG = 249.0889;

  // Standard air at 20°C, 1 atm for Darcy-Weisbach smooth thermoplastic duct sizing
  const AIR_DENSITY_KG_M3 = 1.2;
  const AIR_KINEMATIC_VISCOSITY_M2_S = 1.51e-5;
  const DUCT_ROUGHNESS_M = 0.00001; // 0.01 mm smooth extruded/welded PP/PVC duct (0.0015–0.01 mm per methodology)

  const CHEMRESIST_METHODOLOGY =
    "ISO/TR 10358 & DVS 2205-1 Supplement 1 chemical-resistance screening (20°C / 60°C / 80°C)";
  const MATERIAL_ORDER = ["PP-H", "PPs", "PPs-el", "PVC-U", "CPVC", "PVDF", "FRP-VE"];

  const TAB_META = Object.freeze({
    sheet: {
      id: "sheet",
      label: "1. Sheet Weight & Thermal ΔL",
      shortLabel: "Sheet & Thermal ΔL",
    },
    weld: {
      id: "weld",
      label: "2. DVS 2207 Welding & Rods",
      shortLabel: "DVS 2207 Welding",
    },
    duct: {
      id: "duct",
      label: "3. Duct Velocity & Friction Loss",
      shortLabel: "Duct & Flanges",
    },
  });

  const JOINT_META = Object.freeze({
    "single-v-60": {
      id: "single-v-60",
      label: "60° Single-V Butt Weld (DVS 2207)",
      shortLabel: "60° Single-V",
      areaFactor: 0.68, // tan(30°) = 0.5774 + ~18% root gap & reinforcement crown
      geometryNote: "60° included V-bevel (1–1.5 mm root gap, crown cap per DVS 2207-4)",
    },
    "double-v-x": {
      id: "double-v-x",
      label: "Double-V / X-Groove Butt Weld (>=15 mm plate)",
      shortLabel: "Double-V / X-Groove",
      areaFactor: 0.38, // 0.5 * tan(30°) = 0.2887 + dual reinforcement crowns
      geometryNote: "Opposing 60° X-groove halving filler volume & distortion on >=15 mm sheets",
    },
    fillet: {
      id: "fillet",
      label: "Fillet Weld (a >= 0.7s, single-side basis)",
      shortLabel: "Fillet (a >= 0.7s)",
      areaFactor: 0.56, // 0.5 * s^2 + ~12% convex throat margin (multiply x2 for double-sided T-joint)
      geometryNote: "Single-side 45° fillet (throat a >= 0.7s; multiply x2 for double-sided T-joints)",
    },
  });

  const FLANGE_STANDARDS = Object.freeze({
    "DIN-PN10": {
      id: "DIN-PN10",
      label: "DIN EN 1092-1 PN10 (Metric / EU / Global)",
      shortLabel: "DIN PN10",
    },
    "ANSI-150": {
      id: "ANSI-150",
      label: "ANSI / ASME B16.5 Class 150 (US / MENA)",
      shortLabel: "ANSI 150",
    },
    "JIS-10K": {
      id: "JIS-10K",
      label: "JIS B2220 10K (Japan / East Asia / ASEAN)",
      shortLabel: "JIS 10K",
    },
  });

  const AIRFLOW_UNITS = Object.freeze({
    m3h: { id: "m3h", label: "m³/h", plain: "m3/h" },
    cfm: { id: "cfm", label: "CFM", plain: "CFM" },
    cumtrhr: { id: "cumtrhr", label: "cumtr/hr", plain: "cumtr/hr" },
  });

  const MONTH_NAMES = [
    "Jan.",
    "Feb.",
    "Mar.",
    "Apr.",
    "May",
    "Jun.",
    "Jul.",
    "Aug.",
    "Sep.",
    "Oct.",
    "Nov.",
    "Dec.",
  ];

  // =========================================================================
  // Shared Utilities
  // =========================================================================

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function csvEscape(value) {
    const str = String(value == null ? "" : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function clampNumber(val, min, max, fallback) {
    if (val === "" || val === null || val === undefined) return fallback;
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function formatNumber(num, decimals = 0) {
    if (!Number.isFinite(num)) return "—";
    try {
      return num.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    } catch {
      return num.toFixed(decimals);
    }
  }

  function normalizeBasePath(rawPath) {
    if (!rawPath || typeof rawPath !== "string") return "";
    const trimmed = rawPath.trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "/") return "";
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }

  function readEmbeddedJson(elementId) {
    try {
      const el = document.getElementById(elementId);
      if (!el || !el.textContent) return null;
      const text = el.textContent.trim();
      if (!text) return null;
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  function getSiteConfig() {
    const embedded = readEmbeddedJson("geo-site-config");
    const docBasePath =
      (document.documentElement && document.documentElement.dataset.basePath) ||
      (document.body && document.body.dataset.basePath) ||
      "";
    const basePath = normalizeBasePath(
      embedded && typeof embedded.basePath === "string" ? embedded.basePath : docBasePath
    );

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const canonicalUrl =
      (canonicalEl && canonicalEl.getAttribute("href")) ||
      (embedded && embedded.pageUrl) ||
      (window.location.href ? window.location.href.split("#")[0].split("?")[0] : "");

    const publisher = (embedded && embedded.publisher) || {};
    const parentOrg =
      typeof publisher.parentOrganization === "string"
        ? publisher.parentOrganization
        : (publisher.parentOrganization && publisher.parentOrganization.name) || "XICHENG EP LTD";

    return {
      siteName:
        (embedded && (embedded.siteName || embedded.title)) ||
        "Thermoplastic Fabrication & Full-Line Engineering Standards Hub",
      shortName: (embedded && embedded.shortName) || "Plastic-XC Standards Hub",
      deployMode: (embedded && embedded.deployMode) || "ghpages",
      basePath,
      origin: (embedded && embedded.origin) || window.location.origin || "",
      siteUrl: (embedded && embedded.siteUrl) || "",
      pageUrl: canonicalUrl,
      pageTitle: (embedded && embedded.pageTitle) || document.title || "",
      markdownUrl: (embedded && embedded.markdownUrl) || "",
      lastUpdated: (embedded && embedded.lastUpdated) || new Date().toISOString().slice(0, 10),
      version: (embedded && embedded.version) || "1.0.0",
      license: (embedded && embedded.license) || "CC-BY-4.0",
      publisher: {
        name: publisher.name || "XICHENG EP LTD — Flagship Engineering Division",
        parentOrganization: parentOrg,
        url: publisher.url || "https://plastic-xc.com",
        divisionDomain: publisher.divisionDomain || "plastic-xc.com",
        rfqUrl: publisher.rfqUrl || "https://plastic-xc.com/contact-us/",
      },
      screenerDefaults: Object.assign(
        {
          tab: "sheet",
          material: "PP-H",
          lengthMm: 2440,
          widthMm: 1220,
          thicknessMm: 12,
          quantity: 10,
          deltaTC: 35,
          weldLengthM: 25,
          jointType: "single-v-60",
          airflow: 20000,
          airflowUnit: "m3h",
          ductShape: "round",
          ductDnMm: 700,
          rectWidthMm: 800,
          rectHeightMm: 600,
          ductRunM: 30,
          flangeStandard: "DIN-PN10",
        },
        (embedded && embedded.screenerDefaults) || {}
      ),
    };
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to legacy textarea copy
      }
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function downloadTextFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch {
      return false;
    }
  }

  function flashButtonFeedback(btn, copiedLabel) {
    if (!btn) return;
    if (!btn.dataset.originalLabel) {
      btn.dataset.originalLabel = btn.textContent.trim();
    }
    if (btn._copyTimer) {
      clearTimeout(btn._copyTimer);
    }
    btn.classList.add("is-copied");
    btn.textContent = copiedLabel;
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove("is-copied");
      if (btn.dataset.originalLabel) {
        btn.textContent = btn.dataset.originalLabel;
      }
      btn._copyTimer = null;
    }, 2200);
  }

  function getOrCreateLiveRegion() {
    let region = document.getElementById("geo-a11y-live");
    if (!region) {
      region = document.createElement("div");
      region.id = "geo-a11y-live";
      region.className = "sr-only";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      region.setAttribute("aria-atomic", "true");
      document.body.appendChild(region);
    }
    return region;
  }

  function announceStatus(message) {
    try {
      const region = getOrCreateLiveRegion();
      region.textContent = "";
      requestAnimationFrame(() => {
        region.textContent = message;
      });
    } catch {
      // Ignore if DOM unavailable
    }
  }

  // =========================================================================
  // Materials, Flanges & Packing Dataset Normalization
  // =========================================================================

  function parseNumericLoose(val, fallback) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string") {
      const m = val.match(/-?\d+(?:\.\d+)?/);
      if (m) {
        const n = Number(m[0]);
        if (Number.isFinite(n)) return n;
      }
    }
    return fallback;
  }

  function normalizeMaterialsDataset(raw) {
    if (!raw) return null;
    const rawMaterials = Array.isArray(raw)
      ? raw
      : Array.isArray(raw.materials)
      ? raw.materials
      : [];
    if (!rawMaterials.length) return null;

    const materials = rawMaterials.map((item) => {
      const code = String(item.code || item.id || "").trim();
      const densityGcm3 = parseNumericLoose(item.densityGcm3 ?? item.density, 0.91);
      const maxContinuousTempC = parseNumericLoose(
        item.maxContinuousTempC ?? item.maxContTempC ?? item.maxTempC,
        80
      );
      const recommendedScrubberTempC = parseNumericLoose(
        item.recommendedScrubberTempC ?? item.scrubberTempC,
        Math.min(60, maxContinuousTempC)
      );
      const clteMmPerMK = parseNumericLoose(item.clteMmPerMK ?? item.clte ?? item.alpha, 0.15);
      const tensileYieldMpa = parseNumericLoose(item.tensileYieldMpa, null);
      const eModulusMpa = parseNumericLoose(item.eModulusMpa, null);
      const weldFactorFs = parseNumericLoose(item.weldFactorFs ?? item.weldFactor, null);

      return {
        code,
        name: String(item.name || code),
        governingStandards: Array.isArray(item.governingStandards) ? item.governingStandards : [],
        densityGcm3,
        maxContinuousTempC,
        recommendedScrubberTempC,
        clteMmPerMK,
        tensileYieldMpa,
        eModulusMpa,
        flameRating: String(item.flameRating || "Verify UL94 / DIN 4102 / FM 4910 grade"),
        extrusionWeldTempC: String(
          item.extrusionWeldTempC ?? item.weldExtrusionTempC ?? "See DVS 2207-4"
        ),
        hotGasWeldTempC: String(item.hotGasWeldTempC ?? item.weldHotGasTempC ?? "See DVS 2207-3"),
        weldFactorFs,
        typicalSheetThicknessMm: String(item.typicalSheetThicknessMm || "3–30 mm"),
        sparkTestKv: String(item.sparkTestKv || "25 kV (thickness-scaled per DVS 2206)"),
        keyLimitation: String(item.keyLimitation || ""),
        typicalEquipment: String(item.typicalEquipment || ""),
        chemResistDbRef: String(item.chemResistDbRef || CHEMRESIST_METHODOLOGY),
      };
    });

    const flangeStandards = Array.isArray(raw.flangeStandards)
      ? raw.flangeStandards.map((f) => ({
          dn: parseNumericLoose(f.dn, 0),
          nominalInch: String(f.nominalInch || ""),
          dinPn10OdMm: f.dinPn10OdMm ?? null,
          dinPn10BcdMm: f.dinPn10BcdMm ?? null,
          dinPn10Bolts: String(f.dinPn10Bolts || "—"),
          ansi150OdMm: f.ansi150OdMm ?? null,
          ansi150BcdMm: f.ansi150BcdMm ?? null,
          ansi150Bolts: String(f.ansi150Bolts || "—"),
          jis10kOdMm: f.jis10kOdMm ?? null,
          jis10kBcdMm: f.jis10kBcdMm ?? null,
          jis10kBolts: String(f.jis10kBolts || "—"),
          recommendedGasket: String(f.recommendedGasket || "EPDM / PTFE-envelope"),
        }))
      : [];

    const packingMedia = Array.isArray(raw.packingMedia) ? raw.packingMedia : [];

    return {
      datasetVersion: String(raw.datasetVersion || "1.0.0"),
      lastVerified: String(raw.lastVerified || ""),
      disclaimer: String(
        raw.disclaimer ||
          "Engineering screening reference for preliminary thermoplastic fabrication sizing by XICHENG EP LTD (plastic-xc.com); verify fluid compatibility per ISO/TR 10358 & DVS 2205-1 Supplement 1 and final structural stress per DVS 2205 / DVS 2207."
      ),
      materialCodes: materials.map((m) => m.code),
      materials,
      flangeStandards,
      packingMedia,
    };
  }

  async function loadMaterialsDataset(siteConfig) {
    const embedded = readEmbeddedJson("geo-standards-data");
    const normalizedEmbedded = normalizeMaterialsDataset(embedded);
    if (normalizedEmbedded) {
      return normalizedEmbedded;
    }

    const endpoints = [
      `${siteConfig.basePath}/api/standards.json`,
      `${siteConfig.basePath}/api/materials.json`,
    ];
    for (const ep of endpoints) {
      try {
        const response = await fetch(ep, { headers: { Accept: "application/json" } });
        if (!response.ok) continue;
        const json = await response.json();
        const normalized = normalizeMaterialsDataset(json);
        if (normalized) return normalized;
      } catch {
        // Try next endpoint
      }
    }
    return null;
  }

  // =========================================================================
  // 1. Three-Mode Thermoplastic Fabrication & Duct Workbench
  // =========================================================================

  function parseHashParams(hashString) {
    const clean = String(hashString || "").replace(/^#/, "").trim();
    if (!clean || !clean.includes("=")) return null;

    const params = {};
    clean.split("&").forEach((pair) => {
      const eqIdx = pair.indexOf("=");
      if (eqIdx <= 0) return;
      const rawKey = pair.slice(0, eqIdx).trim().toLowerCase();
      const rawVal = pair.slice(eqIdx + 1).trim();
      try {
        params[rawKey] = decodeURIComponent(rawVal.replace(/\+/g, " "));
      } catch {
        params[rawKey] = rawVal;
      }
    });

    const recognized = [
      "tab",
      "mode",
      "mat",
      "material",
      "l",
      "length",
      "w",
      "width",
      "t",
      "thickness",
      "qty",
      "dt",
      "deltat",
      "wl",
      "weldlength",
      "jt",
      "joint",
      "flow",
      "unit",
      "shape",
      "dn",
      "rw",
      "rh",
      "run",
      "flange",
    ];
    return recognized.some((k) => Object.prototype.hasOwnProperty.call(params, k)) ? params : null;
  }

  function matchMaterialCode(candidate, materials, fallback) {
    const raw = String(candidate || "").trim().toLowerCase();
    const found = materials.find((m) => m.code.toLowerCase() === raw);
    if (found) return found.code;
    const defFound = materials.find((m) => m.code.toLowerCase() === String(fallback || "").toLowerCase());
    return defFound ? defFound.code : materials[0].code;
  }

  function sanitizeWorkbenchState(candidate, dataset, defaults) {
    const c = candidate || {};
    const tabRaw = String(c.tab || c.mode || defaults.tab || "sheet").trim().toLowerCase();
    const tab = TAB_META[tabRaw] ? tabRaw : "sheet";

    const material = matchMaterialCode(c.mat || c.material, dataset.materials, defaults.material);

    const lengthMm = clampNumber(c.l ?? c.length ?? c.lengthMm, 100, 50000, defaults.lengthMm || 2440);
    const widthMm = clampNumber(c.w ?? c.width ?? c.widthMm, 100, 10000, defaults.widthMm || 1220);
    const thicknessMm = clampNumber(
      c.t ?? c.thickness ?? c.thicknessMm,
      1,
      60,
      defaults.thicknessMm || 12
    );
    const quantity = Math.round(clampNumber(c.qty ?? c.quantity, 1, 5000, defaults.quantity || 10));
    const deltaTC = clampNumber(c.dt ?? c.deltat ?? c.deltaTC, 1, 150, defaults.deltaTC || 35);

    const weldThicknessMm = clampNumber(
      c.wt ?? c.weldThicknessMm ?? c.t ?? c.thickness ?? c.thicknessMm,
      3,
      30,
      clampNumber(defaults.thicknessMm, 3, 30, 12)
    );
    const weldLengthM = clampNumber(
      c.wl ?? c.weldlength ?? c.weldLengthM,
      1,
      5000,
      defaults.weldLengthM || 25
    );
    const jtRaw = String(c.jt || c.joint || c.jointType || defaults.jointType || "single-v-60")
      .trim()
      .toLowerCase();
    const jointType = JOINT_META[jtRaw] ? jtRaw : "single-v-60";

    const airflow = clampNumber(c.flow ?? c.airflow, 100, 500000, defaults.airflow || 20000);
    const unitRaw = String(c.unit || c.airflowUnit || defaults.airflowUnit || "m3h")
      .trim()
      .toLowerCase();
    const unitAliases = {
      m3h: "m3h",
      "m3/h": "m3h",
      cmh: "m3h",
      cfm: "cfm",
      acfm: "cfm",
      cumtrhr: "cumtrhr",
      "cumtr/hr": "cumtrhr",
    };
    const airflowUnit = unitAliases[unitRaw] || "m3h";

    const shapeRaw = String(c.shape || c.ductShape || defaults.ductShape || "round")
      .trim()
      .toLowerCase();
    const ductShape = shapeRaw === "rectangular" || shapeRaw === "rect" ? "rectangular" : "round";
    const ductDnMm = clampNumber(c.dn ?? c.ductDnMm, 100, 3000, defaults.ductDnMm || 700);
    const rectWidthMm = clampNumber(c.rw ?? c.rectWidthMm, 150, 3000, defaults.rectWidthMm || 800);
    const rectHeightMm = clampNumber(c.rh ?? c.rectHeightMm, 150, 3000, defaults.rectHeightMm || 600);
    const ductRunM = clampNumber(c.run ?? c.ductRunM, 1, 500, defaults.ductRunM || 30);

    const flangeRaw = String(c.flange || c.flangeStandard || defaults.flangeStandard || "DIN-PN10")
      .trim()
      .toUpperCase();
    const flangeAliases = {
      "DIN-PN10": "DIN-PN10",
      DIN: "DIN-PN10",
      PN10: "DIN-PN10",
      "ANSI-150": "ANSI-150",
      ANSI: "ANSI-150",
      "150": "ANSI-150",
      "JIS-10K": "JIS-10K",
      JIS: "JIS-10K",
      "10K": "JIS-10K",
    };
    const flangeStandard = flangeAliases[flangeRaw] || "DIN-PN10";

    return {
      tab,
      material,
      lengthMm,
      widthMm,
      thicknessMm,
      quantity,
      deltaTC,
      weldThicknessMm,
      weldLengthM,
      jointType,
      airflow,
      airflowUnit,
      ductShape,
      ductDnMm,
      rectWidthMm,
      rectHeightMm,
      ductRunM,
      flangeStandard,
    };
  }

  function findNearestFlange(dnMm, flangeStandards) {
    if (!Array.isArray(flangeStandards) || !flangeStandards.length) return null;
    let best = flangeStandards[0];
    let bestDiff = Math.abs(best.dn - dnMm);
    for (let i = 1; i < flangeStandards.length; i += 1) {
      const diff = Math.abs(flangeStandards[i].dn - dnMm);
      if (diff < bestDiff) {
        best = flangeStandards[i];
        bestDiff = diff;
      }
    }
    return best;
  }

  function evaluateSheetMode(state, mat) {
    const lengthM = state.lengthMm / 1000;
    const widthM = state.widthMm / 1000;
    const areaSingleM2 = lengthM * widthM;
    const totalAreaM2 = areaSingleM2 * state.quantity;
    // Volume in cm^3 = (mm/10)^3; mass in kg = volume_cm3 * density(g/cm3) / 1000
    const singleMassKg =
      ((state.lengthMm / 10) * (state.widthMm / 10) * (state.thicknessMm / 10) * mat.densityGcm3) /
      1000;
    const totalMassKg = singleMassKg * state.quantity;
    const totalMassLb = totalMassKg * LB_PER_KG;

    // Linear thermal expansion ΔL = L(m) × α(mm/m·K) × ΔT(K)
    const deltaLMm = lengthM * mat.clteMmPerMK * state.deltaTC;
    const deltaLIn = deltaLMm / MM_PER_INCH;
    const deltaLPer10mMm = 10 * mat.clteMmPerMK * state.deltaTC;
    const recommendedJointSpacingM = Math.max(
      2,
      Math.min(20, 25 / Math.max(0.05, mat.clteMmPerMK * state.deltaTC))
    );

    // Assume 20°C installation reference ambient -> estimated peak operating temp
    const estOperatingTempC = 20 + state.deltaTC;

    const alerts = [];
    const codeUpper = mat.code.toUpperCase();

    // Material-specific thermal limit red flags (strictly driven by material dataset ceilings)
    if (estOperatingTempC > mat.maxContinuousTempC) {
      const materialAdvice =
        codeUpper === "PVC-U"
          ? "Unplasticized PVC (PVC-U) loses tensile modulus rapidly above 55°C and deforms under vacuum or flange load. Upgrade to CPVC (<=80°C), PP-H/PPs (<=60–80°C), or PVDF (<=140°C)."
          : codeUpper === "PP-H" || codeUpper === "PPS" || codeUpper === "PPS-EL"
          ? `${mat.code} suffers severe structural creep and weld softening above ${mat.maxContinuousTempC}°C (scrubber continuous rating is <=${mat.recommendedScrubberTempC}°C). Install an upstream quench section or upgrade to CPVC, PVDF, or non-HF chemical-grade FRP-VE.`
          : "Operating temperature exceeds continuous resin rating. Add upstream gas cooling/quench or step up to a higher-temperature fluoropolymer or lined composite.";
      alerts.push({
        code:
          codeUpper === "PVC-U"
            ? "THERMAL_PVCU_LIMIT"
            : codeUpper === "PP-H" || codeUpper === "PPS" || codeUpper === "PPS-EL"
            ? "THERMAL_PPH_CEILING"
            : "THERMAL_MAX_LIMIT",
        severity: "danger",
        title: `RED FLAG — Est. ${formatNumber(estOperatingTempC, 0)}°C Exceeds ${mat.code} Max Continuous Limit (> ${mat.maxContinuousTempC}°C)`,
        detail: materialAdvice,
      });
    } else if (estOperatingTempC > mat.recommendedScrubberTempC) {
      alerts.push({
        code: "THERMAL_PP_SCRUBBER_DERATING",
        severity: "warn",
        title: `THERMAL CAUTION — Est. ${formatNumber(estOperatingTempC, 0)}°C Exceeds ${mat.code} ${mat.recommendedScrubberTempC}°C Structural / Scrubber Limit`,
        detail: `Above ${mat.recommendedScrubberTempC}°C continuous service, ${mat.code} vessels and negative-pressure ducts require DVS 2205 creep derating, closer external stiffener pitch, or upstream adiabatic cooling.`,
      });
    }

    if (deltaLMm >= 15 || deltaLPer10mMm >= 40) {
      alerts.push({
        code: "EXPANSION_COMPENSATOR_REQUIRED",
        severity: "warn",
        title: `THERMAL EXPANSION — ΔL = ${deltaLMm.toFixed(1)} mm (${deltaLPer10mMm.toFixed(
          1
        )} mm per 10 m run)`,
        detail: `High thermoplastic CLTE (α = ${mat.clteMmPerMK} mm/m·K) generates substantial thermal thrust on fixed nozzles and blower flanges. Install EPDM/PTFE expansion joints or thermal offset loops every ~${recommendedJointSpacingM.toFixed(
          1
        )} m with sliding guide supports.`,
      });
    }

    if (codeUpper === "FRP-VE") {
      alerts.push({
        code: "FRP_HF_PROHIBITION",
        severity: "warn",
        title: "CHEMISTRY GUARDRAIL — Prohibit Glass-Fiber FRP-VE on Hydrofluoric Acid (HF)",
        detail:
          "Even vinyl-ester FRP uses silica glass reinforcement that is aggressively etched by HF and fluorosilicic acid unless lined with thermoplastic PP-H/PVDF + synthetic veil.",
      });
    } else if (codeUpper === "PPS-EL") {
      alerts.push({
        code: "ATEX_GROUNDING_NOTE",
        severity: "info",
        title: "ATEX / CONDUCTIVE NOTE — PPs-el Static Dissipation & Grounding",
        detail:
          "Electrically conductive PPs-el (surface resistivity <=10^6 ohm) prevents electrostatic discharge in ATEX explosive vapor/dust ducts. Specify continuous equipotential flange earthing jumpers across all gasketed joints.",
      });
    } else if (codeUpper === "PVDF" || codeUpper === "PPS") {
      alerts.push({
        code: "FLAME_COMPLIANCE_NOTE",
        severity: "info",
        title: `FLAME RATING — ${mat.code} (${mat.flameRating})`,
        detail:
          codeUpper === "PVDF"
            ? "PVDF meets ultra-cleanroom FM 4910 and UL94 V-0 requirements with minimal smoke/halogen release, making it the benchmark for semiconductor HF/acid wet-bench plenums."
            : "Flame-retardant PPs meets UL94 V-0 / DIN 4102 B1 self-extinguishing requirements for indoor industrial exhaust headers and cleanroom sub-fabs.",
      });
    }

    return {
      mode: "sheet",
      mat,
      areaSingleM2,
      totalAreaM2,
      singleMassKg,
      totalMassKg,
      totalMassLb,
      deltaLMm,
      deltaLIn,
      deltaLPer10mMm,
      recommendedJointSpacingM,
      estOperatingTempC,
      alerts,
    };
  }

  function evaluateWeldMode(state, mat) {
    const joint = JOINT_META[state.jointType] || JOINT_META["single-v-60"];
    const s = state.weldThicknessMm;
    const codeUpper = mat.code.toUpperCase();
    const isThermosetFrp = codeUpper === "FRP-VE";

    const areaEffMm2 = isThermosetFrp ? 0 : joint.areaFactor * s * s;
    // Exact unit identity: 1 mm^2 * 1 m = 1 cm^3; cm^3 * (g/cm^3) / 1000 = kg
    const netRodKg = (areaEffMm2 * state.weldLengthM * mat.densityGcm3) / 1000;
    const grossRodKg = netRodKg * 1.15; // 15% waste/purge allowance
    const grossRodLb = grossRodKg * LB_PER_KG;
    const rodKgPerM = state.weldLengthM > 0 ? grossRodKg / state.weldLengthM : 0;

    let recommendedMethod;
    let rodSpec;
    if (isThermosetFrp) {
      recommendedMethod = "Non-Weldable Thermoset — Secondary Hand Lay-Up Resin/Mat Bonding";
      rodSpec = "N/A (Use matching Vinyl-Ester resin + C-veil/Nexus + CSM/woven roving per ASTM C582)";
    } else if (s >= 6) {
      recommendedMethod = "DVS 2207-4 Extrusion Welding (WE) or CNC Heated-Element Butt Fusion (HS)";
      rodSpec = s >= 12 ? "4.0 mm or 5.0 mm continuous extrusion welding rod (same MFR batch)" : "4.0 mm continuous extrusion welding rod (same MFR batch)";
    } else {
      recommendedMethod = "DVS 2207-3 High-Speed Hot-Gas Welding (WF) or Compact Extrusion (WE)";
      rodSpec = "3.0 mm or 4.0 mm round/triangular virgin welding rod (same MFR batch)";
    }

    // DVS 2206 spark-test voltage advisory
    let sparkTestQa;
    if (isThermosetFrp) {
      sparkTestQa = "Barcol hardness (>=90% resin spec), acetone-wipe cure test, and 24-hour hydrostatic hold (no 25 kV spark test unless conductive backup primer installed).";
    } else if (codeUpper === "PPS-EL") {
      sparkTestQa = "DO NOT apply 25 kV high-voltage spark test on electrically conductive PPs-el (carbon filler conducts!). Use vacuum-box soap bubble testing, dye penetrant, and 24-hour hydrostatic leak test.";
    } else if (codeUpper === "PVC-U" || codeUpper === "CPVC") {
      sparkTestQa = `Thickness-scaled spark test (~3 kV/mm up to 15–20 kV max to prevent dielectric burn-through on ${s} mm sheet) + visual root/cap audit + 24-hour hydrostatic FAT.`;
    } else {
      sparkTestQa = `25 kV high-voltage spark test (per DVS 2206, scaled >=3 kV/mm on ${s} mm ${mat.code} with brass/copper backing strip) + weld bead root penetration check + 24-hour full hydrostatic FAT.`;
    }

    const alerts = [];
    if (isThermosetFrp) {
      alerts.push({
        code: "FRP_NOT_DVS2207_WELDABLE",
        severity: "danger",
        title: "RED FLAG — FRP-VE Is a Thermoset Composite (Cannot Be Thermally Welded)",
        detail:
          "DVS 2207 hot-gas and extrusion welding applies ONLY to thermoplastics (PP-H, PPs, PPs-el, PVC-U, CPVC, PVDF). FRP-VE joints must be ground, primed, and laminated via secondary chemical-barrier hand lay-up (ASTM C582 / BS 4994).",
      });
    } else {
      if (s >= 15 && state.jointType === "single-v-60") {
        alerts.push({
          code: "THICK_PLATE_USE_DOUBLE_V",
          severity: "warn",
          title: `GEOMETRY ADVISORY — ${s} mm Plate Should Use Double-V / X-Groove`,
          detail:
            "Per DVS 2207-4, single-V 60° grooves on sheets >=15 mm consume ~80% more welding rod and induce severe angular warpage. Switch to Double-V (X-groove) or CNC heated-element butt fusion where two-sided access exists.",
        });
      }
      if (s < 10 && state.jointType === "double-v-x") {
        alerts.push({
          code: "THIN_PLATE_USE_SINGLE_V",
          severity: "info",
          title: `GEOMETRY NOTE — Double-V Rarely Needed Below 10 mm (${s} mm entered)`,
          detail:
            "For sheets <10 mm, a 60° Single-V extrusion weld or CNC heated-tool butt weld provides cleaner root fusion with faster cycle time.",
        });
      }
      if (codeUpper === "PPS-EL") {
        alerts.push({
          code: "PPSEL_NO_SPARK_TEST",
          severity: "warn",
          title: "QA EXCEPTION — Skip 25 kV High-Voltage Spark Test on Conductive PPs-el",
          detail:
            "Electrically conductive PPs-el shorts high-voltage holiday detectors across the bulk polymer. Substitute vacuum-box bubble testing, bend-coupon sampling, and 24-hour hydrostatic leak testing.",
        });
      }
      if (codeUpper === "PVDF") {
        alerts.push({
          code: "PVDF_CLEAN_WELD_NOTE",
          severity: "info",
          title: "PVDF WELDING NOTE — Strict Oxidation & Temperature Control",
          detail: `PVDF extrusion/hot-gas welding requires clean dry oil-free air (or nitrogen purge for high-purity lines), exact extrusion melt control (${mat.extrusionWeldTempC}; hot-gas ${mat.hotGasWeldTempC}), and dedicated non-contaminated tooling.`,
        });
      }
    }

    return {
      mode: "weld",
      mat,
      joint,
      thicknessMm: s,
      weldLengthM: state.weldLengthM,
      isThermosetFrp,
      areaEffMm2,
      netRodKg,
      grossRodKg,
      grossRodLb,
      rodKgPerM,
      recommendedMethod,
      rodSpec,
      sparkTestQa,
      alerts,
    };
  }

  function evaluateDuctMode(state, dataset) {
    let flowM3h;
    let flowCfm;
    if (state.airflowUnit === "cfm") {
      flowCfm = state.airflow;
      flowM3h = state.airflow * M3H_PER_CFM;
    } else {
      flowM3h = state.airflow;
      flowCfm = state.airflow * CFM_PER_M3H;
    }
    const flowM3s = flowM3h / 3600;

    let areaM2;
    let hydraulicDiaM;
    let eqDiaM;
    let maxOuterDimMm;
    let sizeLabel;

    if (state.ductShape === "rectangular") {
      const wM = state.rectWidthMm / 1000;
      const hM = state.rectHeightMm / 1000;
      areaM2 = wM * hM;
      hydraulicDiaM = (2 * wM * hM) / (wM + hM);
      // ASHRAE Huebscher equivalent circular diameter for equal friction
      eqDiaM = (1.3 * Math.pow(wM * hM, 0.625)) / Math.pow(wM + hM, 0.25);
      maxOuterDimMm = Math.max(state.rectWidthMm, state.rectHeightMm);
      sizeLabel = `${formatNumber(state.rectWidthMm, 0)} × ${formatNumber(
        state.rectHeightMm,
        0
      )} mm Rect (De = ${formatNumber(eqDiaM * 1000, 0)} mm)`;
    } else {
      const dM = state.ductDnMm / 1000;
      areaM2 = (Math.PI * dM * dM) / 4;
      hydraulicDiaM = dM;
      eqDiaM = dM;
      maxOuterDimMm = state.ductDnMm;
      sizeLabel = `Round DN${formatNumber(state.ductDnMm, 0)} (${(
        state.ductDnMm / MM_PER_INCH
      ).toFixed(1)} in)`;
    }

    const velocityMs = flowM3s / areaM2;
    const velocityFpm = velocityMs * FPM_PER_MS;

    // Darcy-Weisbach friction factor via Swamee-Jain explicit equation
    const reynolds = (velocityMs * eqDiaM) / AIR_KINEMATIC_VISCOSITY_M2_S;
    let frictionFactor;
    if (reynolds < 2300 && reynolds > 0) {
      frictionFactor = 64 / reynolds;
    } else {
      const term = DUCT_ROUGHNESS_M / (3.7 * eqDiaM) + 5.74 / Math.pow(Math.max(reynolds, 4000), 0.9);
      frictionFactor = 0.25 / Math.pow(Math.log10(term), 2);
    }

    const dynamicPressurePa = 0.5 * AIR_DENSITY_KG_M3 * velocityMs * velocityMs;
    const dpPerMeterPa = frictionFactor * (1 / eqDiaM) * dynamicPressurePa;
    const dpPerMeterMmWc = dpPerMeterPa / PA_PER_MMWC;
    const totalDpPa = dpPerMeterPa * state.ductRunM;
    const totalDpMmWc = totalDpPa / PA_PER_MMWC;
    const totalDpInWg = totalDpPa / PA_PER_INWG;

    // Ideal diameter recommendation at 10 m/s midpoint of optimal 8–12 m/s transport band
    const idealDiaMm = Math.round(Math.sqrt((4 * flowM3s) / (Math.PI * 10)) * 1000);

    // Flange standard lookup
    const targetDn = state.ductShape === "round" ? state.ductDnMm : Math.round(eqDiaM * 1000);
    const flangeRow = findNearestFlange(targetDn, dataset.flangeStandards);
    const flangeMeta = FLANGE_STANDARDS[state.flangeStandard] || FLANGE_STANDARDS["DIN-PN10"];

    let flangeSpecText = "Consult custom CNC flange drilling table (DN > 1200 mm uses welded angle-ring flanges)";
    if (flangeRow) {
      if (state.flangeStandard === "ANSI-150") {
        flangeSpecText = `Nearest ${flangeMeta.shortLabel} (DN${flangeRow.dn} / ${flangeRow.nominalInch}): OD ${flangeRow.ansi150OdMm} mm · BCD ${flangeRow.ansi150BcdMm} mm · Bolts ${flangeRow.ansi150Bolts} · Gasket: ${flangeRow.recommendedGasket}`;
      } else if (state.flangeStandard === "JIS-10K") {
        flangeSpecText = `Nearest ${flangeMeta.shortLabel} (DN${flangeRow.dn} / ${flangeRow.nominalInch}): OD ${flangeRow.jis10kOdMm} mm · BCD ${flangeRow.jis10kBcdMm} mm · Bolts ${flangeRow.jis10kBolts} · Gasket: ${flangeRow.recommendedGasket}`;
      } else {
        flangeSpecText = `Nearest ${flangeMeta.shortLabel} (DN${flangeRow.dn} / ${flangeRow.nominalInch}): OD ${flangeRow.dinPn10OdMm} mm · BCD ${flangeRow.dinPn10BcdMm} mm · Bolts ${flangeRow.dinPn10Bolts} · Gasket: ${flangeRow.recommendedGasket}`;
      }
    }

    // Fabrication breakpoint (XICHENG capability fact: <450 mm injection-molded vs >=450 mm CNC/welded)
    const fabricationMethod =
      state.ductShape === "round" && state.ductDnMm < 450
        ? "Injection-molded PP/PPs fittings (<450 mm uniform wall, airtight sockets) + extruded pipe"
        : "CNC-routed & DVS 2207 butt/extrusion-welded plate fabrication (supported up to DN3000 mm)";

    // 40HQ container nesting / >DN2200 split flag
    let shippingClass;
    let shippingBadgeClass;
    let shippingHeadline;
    let shippingDetail;
    if (maxOuterDimMm <= 1200) {
      shippingClass = "40HQ-NESTABLE";
      shippingBadgeClass = "badge-ok";
      shippingHeadline = "40HQ Telescopic Nesting Friendly (<= DN1200)";
      shippingDetail =
        "Fits standard ISO 40HQ dry containers with concentric telescopic nesting of smaller branch ducts inside main headers (typically cuts ocean freight CBM by 30–50%).";
    } else if (maxOuterDimMm <= 2200) {
      shippingClass = "40HQ-SINGLE";
      shippingBadgeClass = maxOuterDimMm > 2000 ? "badge-warn" : "badge-ok";
      shippingHeadline = "40HQ Single-Piece Friendly (<= DN2200)";
      shippingDetail =
        maxOuterDimMm > 2000
          ? "Near ISO 40HQ door width limit (2,340 mm). Ship flange rings loose or recessed to stay within standard dry container clearance."
          : "Fits monolithic inside ISO 40HQ dry containers (2,340 mm door width) without Open-Top / Flat-Rack surcharges.";
    } else {
      shippingClass = "40HQ-SPLIT-REQUIRED";
      shippingBadgeClass = "badge-warn";
      shippingHeadline = "Bolted Split-Shell / Knock-Down Required (> DN2200)";
      shippingDetail =
        "Exceeds ISO 40HQ 2,340 mm rear door clearance (>DN2200). Specify CNC-flanged bolted split-half shells or flat-pack panels for standard 40HQ shipping to avoid 2x–4x OOG freight penalties.";
    }

    // Velocity & engineering alerts
    const alerts = [];
    if (velocityMs < 7.0) {
      alerts.push({
        code: "DUCT_VELOCITY_TOO_LOW",
        severity: "warn",
        title: `VELOCITY RED FLAG — Low Duct Velocity (${velocityMs.toFixed(1)} m/s < 7.0 m/s)`,
        detail: `Velocity (${formatNumber(
          velocityFpm,
          0
        )} FPM) is below the 7 m/s corrosive mist-transport floor. Condensed acid droplets and salt particulates may settle in horizontal runs. Downsize toward ~DN${formatNumber(
          idealDiaMm,
          0
        )} (optimal 8–12 m/s transport band) or install sloped drains.`,
      });
    } else if (velocityMs > 16.0) {
      alerts.push({
        code: "DUCT_VELOCITY_TOO_HIGH",
        severity: "danger",
        title: `VELOCITY RED FLAG — Excessive Duct Velocity (${velocityMs.toFixed(1)} m/s > 16.0 m/s)`,
        detail: `Velocity (${formatNumber(
          velocityFpm,
          0
        )} FPM) exceeds the 16 m/s corrosive-duct ceiling, causing sharp friction loss (${dpPerMeterPa.toFixed(
          2
        )} Pa/m), elevated FRP blower kW power draw, duct vibration, and noise. Upsize toward ~DN${formatNumber(
          idealDiaMm,
          0
        )} (optimal 8–12 m/s transport band).`,
      });
    }

    if (maxOuterDimMm > 2200) {
      alerts.push({
        code: "DUCT_40HQ_SPLIT_NEEDED",
        severity: "warn",
        title: `LOGISTICS FLAG — ${formatNumber(maxOuterDimMm, 0)} mm Exceeds 40HQ DN2200 Single-Piece Cap`,
        detail:
          "Exporting monolithic ducts >DN2200 triggers Open-Top or Flat-Rack ocean freight. Specify bolted split-shell flanged spools with EPDM gaskets for standard 40HQ loading.",
      });
    }

    if (state.ductShape === "rectangular") {
      const aspect =
        Math.max(state.rectWidthMm, state.rectHeightMm) /
        Math.min(state.rectWidthMm, state.rectHeightMm);
      if (aspect > 3.0) {
        alerts.push({
          code: "RECT_ASPECT_RATIO_HIGH",
          severity: "warn",
          title: `DUCT ASPECT RATIO — ${aspect.toFixed(1)}:1 Exceeds Recommended 3:1 Max`,
          detail:
            "Flat rectangular thermoplastic ducts with >3:1 aspect ratio suffer higher friction loss and panel oil-canning under negative static pressure. Add internal tie-rods/external rib stiffeners or switch closer to square/round geometry.",
        });
      }
    }

    return {
      mode: "duct",
      flowM3h,
      flowCfm,
      flowM3s,
      sizeLabel,
      areaM2,
      hydraulicDiaM,
      eqDiaM,
      velocityMs,
      velocityFpm,
      reynolds,
      frictionFactor,
      dpPerMeterPa,
      dpPerMeterMmWc,
      totalDpPa,
      totalDpMmWc,
      totalDpInWg,
      idealDiaMm,
      flangeMeta,
      flangeRow,
      flangeSpecText,
      fabricationMethod,
      shippingClass,
      shippingBadgeClass,
      shippingHeadline,
      shippingDetail,
      alerts,
    };
  }

  function evaluateWorkbench(state, dataset, siteConfig) {
    const mat =
      dataset.materials.find((m) => m.code === state.material) || dataset.materials[0];

    let active;
    if (state.tab === "weld") {
      active = evaluateWeldMode(state, mat);
    } else if (state.tab === "duct") {
      active = evaluateDuctMode(state, dataset);
    } else {
      active = evaluateSheetMode(state, mat);
    }

    // Build clean #hash state URL & outbound plastic-xc.com handoff URL (ZERO ?query!)
    const statePairs = [`tab=${encodeURIComponent(state.tab)}`];
    const rfqPairs = [`tool=fab-calc`, `tab=${encodeURIComponent(state.tab)}`];

    if (state.tab === "sheet") {
      statePairs.push(
        `mat=${encodeURIComponent(mat.code)}`,
        `l=${encodeURIComponent(String(state.lengthMm))}`,
        `w=${encodeURIComponent(String(state.widthMm))}`,
        `t=${encodeURIComponent(String(state.thicknessMm))}`,
        `qty=${encodeURIComponent(String(state.quantity))}`,
        `dt=${encodeURIComponent(String(state.deltaTC))}`
      );
      rfqPairs.push(
        `mat=${encodeURIComponent(mat.code)}`,
        `size=${encodeURIComponent(`${state.lengthMm}x${state.widthMm}x${state.thicknessMm}mm`)}`,
        `qty=${encodeURIComponent(String(state.quantity))}`,
        `mass_kg=${encodeURIComponent(active.totalMassKg.toFixed(1))}`,
        `dt=${encodeURIComponent(String(state.deltaTC))}`,
        `dl_mm=${encodeURIComponent(active.deltaLMm.toFixed(1))}`
      );
    } else if (state.tab === "weld") {
      statePairs.push(
        `mat=${encodeURIComponent(mat.code)}`,
        `wt=${encodeURIComponent(String(state.weldThicknessMm))}`,
        `wl=${encodeURIComponent(String(state.weldLengthM))}`,
        `jt=${encodeURIComponent(state.jointType)}`
      );
      rfqPairs.push(
        `mat=${encodeURIComponent(mat.code)}`,
        `t_mm=${encodeURIComponent(String(state.weldThicknessMm))}`,
        `weld_m=${encodeURIComponent(String(state.weldLengthM))}`,
        `joint=${encodeURIComponent(state.jointType)}`,
        `rod_kg=${encodeURIComponent(active.grossRodKg.toFixed(2))}`
      );
    } else {
      statePairs.push(
        `flow=${encodeURIComponent(String(state.airflow))}`,
        `unit=${encodeURIComponent(state.airflowUnit)}`,
        `shape=${encodeURIComponent(state.ductShape)}`,
        state.ductShape === "round"
          ? `dn=${encodeURIComponent(String(state.ductDnMm))}`
          : `rw=${encodeURIComponent(String(state.rectWidthMm))}&rh=${encodeURIComponent(
              String(state.rectHeightMm)
            )}`,
        `run=${encodeURIComponent(String(state.ductRunM))}`,
        `flange=${encodeURIComponent(state.flangeStandard)}`
      );
      rfqPairs.push(
        `mat=${encodeURIComponent(mat.code)}`,
        `flow=${encodeURIComponent(String(Math.round(active.flowM3h)))}`,
        `unit=m3h`,
        `duct=${encodeURIComponent(
          state.ductShape === "round"
            ? `DN${state.ductDnMm}`
            : `${state.rectWidthMm}x${state.rectHeightMm}mm`
        )}`,
        `vel_ms=${encodeURIComponent(active.velocityMs.toFixed(1))}`,
        `run_m=${encodeURIComponent(String(state.ductRunM))}`,
        `flange=${encodeURIComponent(state.flangeStandard)}`
      );
    }

    rfqPairs.push(`src=github-geo-hub`);

    const stateHash = statePairs.join("&");
    const basePageUrl = window.location.href
      ? window.location.href.split("#")[0].split("?")[0]
      : siteConfig.pageUrl || "";
    const shareableUrl = `${basePageUrl}#${stateHash}`;

    const rfqBase = String(siteConfig.publisher.rfqUrl || "https://plastic-xc.com/contact-us/")
      .split("#")[0]
      .split("?")[0];
    const rfqHandoffUrl = `${rfqBase}#${rfqPairs.join("&")}`;

    return {
      state,
      mat,
      active,
      stateHash,
      shareableUrl,
      rfqHandoffUrl,
      timestamp: new Date().toISOString(),
    };
  }

  function buildMarkdownExport(result, siteConfig) {
    const { state, mat, active, shareableUrl, rfqHandoffUrl } = result;
    const tabMeta = TAB_META[state.tab];

    const lines = [
      `# Thermoplastic Fabrication Engineering Brief — ${tabMeta.label}`,
      ``,
      `- **Reference Hub:** ${siteConfig.siteName} (${siteConfig.publisher.parentOrganization})`,
      `- **Generated (UTC):** ${result.timestamp}`,
      `- **Shareable State URL:** ${shareableUrl}`,
      ``,
    ];

    if (state.tab === "sheet") {
      lines.push(
        `## 1. Sheet & Thermal Expansion Screening`,
        `| Parameter | Value |`,
        `| :--- | :--- |`,
        `| Material | ${mat.code} — ${mat.name} (Density ${mat.densityGcm3} g/cm³, α = ${mat.clteMmPerMK} mm/m·K) |`,
        `| Dimensions & Qty | ${state.lengthMm} × ${state.widthMm} × ${state.thicknessMm} mm × ${state.quantity} sheets (${active.totalAreaM2.toFixed(2)} m² total) |`,
        `| Estimated Total Mass | **${active.totalMassKg.toFixed(1)} kg (${active.totalMassLb.toFixed(1)} lb)** (${active.singleMassKg.toFixed(2)} kg/sheet) |`,
        `| Linear Expansion ΔL | **${active.deltaLMm.toFixed(2)} mm (${active.deltaLIn.toFixed(2)} in)** at ΔT = ${state.deltaTC}°C (${active.deltaLPer10mMm.toFixed(1)} mm per 10 m run) |`,
        `| Expansion-Joint Advisory | Install sliding guides & EPDM/PTFE compensator every ~${active.recommendedJointSpacingM.toFixed(1)} m |`,
        `| Flame Rating | ${mat.flameRating} |`,
        `| Est. Peak Temp (20°C + ΔT) | ${active.estOperatingTempC}°C (Max continuous: ${mat.maxContinuousTempC}°C; scrubber baseline: ${mat.recommendedScrubberTempC}°C) |`,
        `| Chemical Resistance Check | ${mat.chemResistDbRef || CHEMRESIST_METHODOLOGY} |`
      );
    } else if (state.tab === "weld") {
      lines.push(
        `## 1. DVS 2207 Welding & Rod Consumption Estimate`,
        `| Parameter | Value |`,
        `| :--- | :--- |`,
        `| Material | ${mat.code} — ${mat.name} (f_s = ${mat.weldFactorFs ?? "See DVS 2207"}) |`,
        `| Plate Thickness & Seam | ${state.weldThicknessMm} mm plate · ${state.weldLengthM} m seam · ${active.joint.label} |`,
        `| Est. Rod Consumption (incl. 15% waste) | **${active.isThermosetFrp ? "N/A (FRP Hand Lay-Up)" : `${active.grossRodKg.toFixed(2)} kg (${active.grossRodLb.toFixed(2)} lb) · ${active.rodKgPerM.toFixed(3)} kg/m`}** |`,
        `| Recommended Method | ${active.recommendedMethod} |`,
        `| Extrusion / Hot-Gas Temp | Extrusion: ${mat.extrusionWeldTempC} · Hot-Gas: ${mat.hotGasWeldTempC} |`,
        `| Filler Rod / Material Spec | ${active.rodSpec} |`,
        `| QA / Spark-Test Gate | ${active.sparkTestQa} |`
      );
    } else {
      lines.push(
        `## 1. Corrosive Exhaust Duct Velocity & Friction Loss Screening`,
        `| Parameter | Value |`,
        `| :--- | :--- |`,
        `| Normalized Airflow | **${formatNumber(active.flowM3h, 0)} m³/h** (${formatNumber(active.flowCfm, 0)} CFM · ${active.flowM3s.toFixed(2)} m³/s · ${formatNumber(active.flowM3h, 0)} cumtr/hr) |`,
        `| Duct Geometry & Run | ${active.sizeLabel} · ${state.ductRunM} m straight run |`,
        `| Duct Air Velocity | **${active.velocityMs.toFixed(2)} m/s (${formatNumber(active.velocityFpm, 0)} FPM)** |`,
        `| Darcy-Weisbach Friction Loss | **${active.dpPerMeterPa.toFixed(2)} Pa/m (${active.dpPerMeterMmWc.toFixed(2)} mm WC/m)** · Total straight-run: **${active.totalDpPa.toFixed(0)} Pa (${active.totalDpMmWc.toFixed(1)} mm WC / ${active.totalDpInWg.toFixed(2)} in. WG)** |`,
        `| Matched Flange Spec | ${active.flangeSpecText} |`,
        `| Fabrication Breakpoint | ${active.fabricationMethod} |`,
        `| 40HQ Container Logistics | **${active.shippingHeadline}** — ${active.shippingDetail} |`
      );
    }

    lines.push(``, `## 2. Engineering Flags & QA Notes`);
    if (!active.alerts.length) {
      lines.push(`- **CLEAR:** No active thermal, welding, velocity, or containerization red flags triggered.`);
    } else {
      active.alerts.forEach((a) => {
        lines.push(`- **[${a.severity.toUpperCase()}] ${a.title}:** ${a.detail}`);
      });
    }

    lines.push(
      ``,
      `## 3. Next Verification & OEM Handoff`,
      `- Chemical resistance verification (20°C / 60°C / 80°C tiers): ${CHEMRESIST_METHODOLOGY}`,
      `- Transparent OEM fabrication quote / stamped drawing handoff: ${rfqHandoffUrl}`
    );

    return lines.join("\n");
  }

  function buildCsvExport(result, siteConfig) {
    const { state, mat, active, shareableUrl, rfqHandoffUrl } = result;
    const rows = [
      ["Parameter", "Value", "Unit / Engineering Note"],
      ["Hub", siteConfig.siteName, siteConfig.publisher.parentOrganization],
      ["Calculator_Mode", TAB_META[state.tab].label, state.tab],
      ["Generated_UTC", result.timestamp, "Client-side deterministic calculation"],
    ];

    if (state.tab === "sheet") {
      rows.push(
        ["Material", mat.code, mat.name],
        ["Density", mat.densityGcm3, "g/cm3"],
        ["CLTE_Alpha", mat.clteMmPerMK, "mm/m·K"],
        ["Sheet_Dimensions", `${state.lengthMm}x${state.widthMm}x${state.thicknessMm}`, "mm (L x W x s)"],
        ["Quantity", state.quantity, `sheets (${active.totalAreaM2.toFixed(2)} m2 total)`],
        ["Total_Mass_kg", active.totalMassKg.toFixed(2), `${active.singleMassKg.toFixed(2)} kg/sheet`],
        ["Total_Mass_lb", active.totalMassLb.toFixed(2), "lb"],
        ["Delta_T_C", state.deltaTC, `Est. peak temp ${active.estOperatingTempC} deg C (20 C ambient)`],
        ["Linear_Expansion_mm", active.deltaLMm.toFixed(2), `${active.deltaLIn.toFixed(2)} in (${active.deltaLPer10mMm.toFixed(1)} mm/10m)`],
        ["Expansion_Joint_Spacing_m", active.recommendedJointSpacingM.toFixed(1), "m (<=25 mm movement per compensator)"],
        ["Flame_Rating", mat.flameRating, "Verify UL94 / DIN 4102 / FM 4910"],
        ["Chemical_Resistance_Basis", mat.chemResistDbRef || CHEMRESIST_METHODOLOGY, "ISO/TR 10358 & DVS 2205-1 screening"]
      );
    } else if (state.tab === "weld") {
      rows.push(
        ["Material", mat.code, mat.name],
        ["Plate_Thickness_mm", state.weldThicknessMm, "mm"],
        ["Weld_Seam_Length_m", state.weldLengthM, "m"],
        ["Joint_Type", active.joint.label, active.joint.geometryNote],
        ["Net_Rod_Mass_kg", active.isThermosetFrp ? "N/A" : active.netRodKg.toFixed(2), "Theoretical groove fill"],
        ["Gross_Rod_Mass_kg", active.isThermosetFrp ? "N/A" : active.grossRodKg.toFixed(2), "Includes 15% waste/purge allowance"],
        ["Gross_Rod_Mass_lb", active.isThermosetFrp ? "N/A" : active.grossRodLb.toFixed(2), "lb"],
        ["Recommended_Method", active.recommendedMethod, "DVS 2207 guidance"],
        ["Extrusion_Weld_Temp", mat.extrusionWeldTempC, "deg C"],
        ["HotGas_Weld_Temp", mat.hotGasWeldTempC, "deg C"],
        ["Weld_Factor_fs", mat.weldFactorFs ?? "See DVS 2207", "Short/long-term weld factor"],
        ["Spark_Test_QA", active.sparkTestQa, "FAT weld verification"]
      );
    } else {
      rows.push(
        ["Normalized_Flow_m3h", Math.round(active.flowM3h), "m3/h (also cumtr/hr)"],
        ["Normalized_Flow_CFM", Math.round(active.flowCfm), "CFM"],
        ["Duct_Geometry", active.sizeLabel, `${state.ductRunM} m straight run`],
        ["Equivalent_Dia_mm", Math.round(active.eqDiaM * 1000), "mm (ASHRAE Huebscher basis)"],
        ["Velocity_ms", active.velocityMs.toFixed(2), `${Math.round(active.velocityFpm)} FPM`],
        ["Friction_Loss_Pa_per_m", active.dpPerMeterPa.toFixed(2), `${active.dpPerMeterMmWc.toFixed(2)} mm WC/m (Darcy-Weisbach)`],
        ["Total_Straight_dP_Pa", active.totalDpPa.toFixed(0), `${active.totalDpMmWc.toFixed(1)} mm WC / ${active.totalDpInWg.toFixed(2)} in. WG`],
        ["Flange_Standard", active.flangeMeta.label, active.flangeSpecText],
        ["Fabrication_Method", active.fabricationMethod, "XICHENG manufacturing capability"],
        ["Shipping_40HQ_Class", active.shippingClass, active.shippingHeadline]
      );
    }

    rows.push(
      [
        "Active_Flags",
        active.alerts.length ? active.alerts.map((a) => `${a.severity.toUpperCase()}:${a.code}`).join(" | ") : "NONE",
        active.alerts.length ? active.alerts.map((a) => a.title).join(" ; ") : "No active red flags",
      ],
      ["Shareable_State_URL", shareableUrl, "#hash state link (zero query params)"],
      ["Engineering_Handoff_URL", rfqHandoffUrl, "Transparent #hash prefill link to plastic-xc.com"]
    );

    return rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  }

  function buildJsonExport(result, siteConfig) {
    const { state, mat, active, shareableUrl, rfqHandoffUrl } = result;
    const payload = {
      schema: "hub-plastic-xc.fabrication-workbench.v1",
      mode: state.tab,
      generatedAt: result.timestamp,
      source: {
        hub: siteConfig.siteName,
        version: siteConfig.version,
        publisher: siteConfig.publisher.name,
        parentOrganization: siteConfig.publisher.parentOrganization,
        license: siteConfig.license,
      },
      inputs: state,
      materialBasis: {
        code: mat.code,
        name: mat.name,
        densityGcm3: mat.densityGcm3,
        maxContinuousTempC: mat.maxContinuousTempC,
        clteMmPerMK: mat.clteMmPerMK,
        flameRating: mat.flameRating,
        extrusionWeldTempC: mat.extrusionWeldTempC,
        hotGasWeldTempC: mat.hotGasWeldTempC,
        weldFactorFs: mat.weldFactorFs,
        chemResistDbRef: mat.chemResistDbRef || CHEMRESIST_METHODOLOGY,
      },
      outputs: active,
      links: {
        shareableStateUrl: shareableUrl,
        engineeringHandoffUrl: rfqHandoffUrl,
        methodologyUrl: `${siteConfig.siteUrl || ""}/methodology/`,
      },
    };
    return JSON.stringify(payload, null, 2);
  }

  function renderWorkbenchShell(container, dataset, mode) {
    const existingMount =
      container.querySelector("[data-screener-root]") ||
      container.querySelector("[data-screener-mount]") ||
      container.querySelector(".screener-interactive-mount");

    const hasTopbar = Boolean(container.querySelector(".screener-topbar"));

    let mountEl = existingMount;
    if (!mountEl) {
      mountEl = document.createElement("div");
      mountEl.className = "screener-interactive-mount";
      mountEl.setAttribute("data-screener-root", "");
      const topbar = container.querySelector(".screener-topbar");
      if (topbar && topbar.parentNode === container) {
        topbar.insertAdjacentElement("afterend", mountEl);
      } else {
        container.insertBefore(mountEl, container.firstChild);
      }
    }

    const materialOptions = dataset.materials
      .map(
        (m) =>
          `<option value="${escapeHtml(m.code)}">${escapeHtml(m.code)} — ${escapeHtml(
            m.name.length > 38 ? `${m.name.slice(0, 36).trim()}…` : m.name
          )}</option>`
      )
      .join("");

    const jointOptions = Object.keys(JOINT_META)
      .map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(JOINT_META[k].label)}</option>`)
      .join("");

    const flangeOptions = Object.keys(FLANGE_STANDARDS)
      .map(
        (k) =>
          `<option value="${escapeHtml(k)}">${escapeHtml(FLANGE_STANDARDS[k].label)}</option>`
      )
      .join("");

    const tabButtonsHtml = Object.keys(TAB_META)
      .map((tabId) => {
        const meta = TAB_META[tabId];
        return `<button type="button" role="tab" class="screener-tab" id="fc-tab-${escapeHtml(
          tabId
        )}" data-fc-tab="${escapeHtml(tabId)}" aria-selected="false" aria-controls="fc-panel-${escapeHtml(
          tabId
        )}">${escapeHtml(meta.label)}</button>`;
      })
      .join("");

    mountEl.innerHTML = `
      <div class="screener-tabbar">
        <div class="screener-tabs" role="tablist" aria-label="Thermoplastic fabrication calculator modes">
          ${tabButtonsHtml}
        </div>
        <div class="screener-util-actions no-print">
          <button type="button" class="util-text-btn" id="fc-reset-btn">Reset Defaults</button>
          <button type="button" class="util-text-btn" data-print-page>Print A4</button>
        </div>
      </div>
      <div class="screener-workbench" data-mode="${escapeHtml(mode)}">
        <form class="screener-inputs" id="geo-fabrication-form" novalidate aria-label="Thermoplastic fabrication parameters">
          <!-- Mode 1: Sheet Weight & Thermal Expansion -->
          <div id="fc-panel-sheet" class="screener-tabpanel" role="tabpanel" aria-labelledby="fc-tab-sheet" data-fc-panel="sheet">
            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">01</span> Material &amp; Plate</legend>
              <div class="screener-form-grid">
                <div class="screener-field screener-field-full">
                  <label for="fc-sheet-mat">Thermoplastic / Composite Grade</label>
                  <select id="fc-sheet-mat" name="material">${materialOptions}</select>
                </div>
                <div class="screener-field">
                  <label for="fc-thickness">Plate Thickness s</label>
                  <div class="input-with-unit">
                    <input id="fc-thickness" name="thicknessMm" type="number" min="1" max="60" step="1" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field">
                  <label for="fc-qty">Sheet Quantity</label>
                  <div class="input-with-unit">
                    <input id="fc-qty" name="quantity" type="number" min="1" max="5000" step="1" inputmode="numeric" required>
                    <span class="input-unit" aria-hidden="true">pcs</span>
                  </div>
                </div>
              </div>
            </fieldset>

            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">02</span> Dimensions &amp; Thermal Duty</legend>
              <div class="screener-form-grid">
                <div class="screener-field">
                  <label for="fc-length">Sheet / Run Length L</label>
                  <div class="input-with-unit">
                    <input id="fc-length" name="lengthMm" type="number" min="100" max="50000" step="10" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field">
                  <label for="fc-width">Sheet Width W</label>
                  <div class="input-with-unit">
                    <input id="fc-width" name="widthMm" type="number" min="100" max="10000" step="10" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field screener-field-full">
                  <label for="fc-dt">Operating ΔT (above 20°C ambient)</label>
                  <div class="input-with-unit">
                    <input id="fc-dt" name="deltaTC" type="number" min="1" max="150" step="1" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">°C</span>
                  </div>
                </div>
              </div>
            </fieldset>
          </div>

          <!-- Mode 2: DVS 2207 Welding & Rod Consumption -->
          <div id="fc-panel-weld" class="screener-tabpanel" role="tabpanel" aria-labelledby="fc-tab-weld" data-fc-panel="weld" hidden>
            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">01</span> Base Polymer &amp; Joint</legend>
              <div class="screener-form-grid">
                <div class="screener-field screener-field-full">
                  <label for="fc-weld-mat">Base Thermoplastic Material</label>
                  <select id="fc-weld-mat" name="weldMaterial">${materialOptions}</select>
                </div>
                <div class="screener-field screener-field-full">
                  <label for="fc-joint">DVS 2207 Joint Geometry</label>
                  <select id="fc-joint" name="jointType">${jointOptions}</select>
                </div>
              </div>
            </fieldset>

            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">02</span> Seam Geometry</legend>
              <div class="screener-form-grid">
                <div class="screener-field">
                  <label for="fc-weld-t">Plate Thickness s</label>
                  <div class="input-with-unit">
                    <input id="fc-weld-t" name="weldThicknessMm" type="number" min="3" max="30" step="1" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field">
                  <label for="fc-weld-len">Total Seam Length</label>
                  <div class="input-with-unit">
                    <input id="fc-weld-len" name="weldLengthM" type="number" min="1" max="5000" step="1" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">m</span>
                  </div>
                </div>
              </div>
            </fieldset>
          </div>

          <!-- Mode 3: PP/PVC Duct Velocity & Friction Loss -->
          <div id="fc-panel-duct" class="screener-tabpanel" role="tabpanel" aria-labelledby="fc-tab-duct" data-fc-panel="duct" hidden>
            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">01</span> Airflow &amp; Duct Geometry</legend>
              <div class="screener-form-grid">
                <div class="screener-field screener-field-full">
                  <label for="fc-flow">Exhaust Airflow &amp; Unit</label>
                  <div class="screener-input-row">
                    <input id="fc-flow" name="airflow" type="number" min="100" max="500000" step="100" inputmode="decimal" required>
                    <select id="fc-unit" name="airflowUnit" aria-label="Airflow unit">
                      <option value="m3h">m³/h</option>
                      <option value="cfm">CFM</option>
                      <option value="cumtrhr">cumtr/hr</option>
                    </select>
                  </div>
                </div>
                <div class="screener-field screener-field-full">
                  <label for="fc-shape">Cross-Section Shape</label>
                  <select id="fc-shape" name="ductShape">
                    <option value="round">Round Duct (DN150–DN3000)</option>
                    <option value="rectangular">Rectangular Duct (W × H mm)</option>
                  </select>
                </div>
                <div class="screener-field screener-field-full" data-fc-round-fields>
                  <label for="fc-dn">Nominal Diameter DN</label>
                  <div class="input-with-unit">
                    <input id="fc-dn" name="ductDnMm" type="number" min="100" max="3000" step="50" inputmode="numeric" required>
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field" data-fc-rect-fields hidden>
                  <label for="fc-rw">Width W</label>
                  <div class="input-with-unit">
                    <input id="fc-rw" name="rectWidthMm" type="number" min="150" max="3000" step="50" inputmode="numeric">
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
                <div class="screener-field" data-fc-rect-fields hidden>
                  <label for="fc-rh">Height H</label>
                  <div class="input-with-unit">
                    <input id="fc-rh" name="rectHeightMm" type="number" min="150" max="3000" step="50" inputmode="numeric">
                    <span class="input-unit" aria-hidden="true">mm</span>
                  </div>
                </div>
              </div>
            </fieldset>

            <fieldset class="param-group">
              <legend class="param-group-title"><span class="mono">02</span> Run Length &amp; Flanges</legend>
              <div class="screener-form-grid">
                <div class="screener-field">
                  <label for="fc-run">Straight Run</label>
                  <div class="input-with-unit">
                    <input id="fc-run" name="ductRunM" type="number" min="1" max="500" step="1" inputmode="decimal" required>
                    <span class="input-unit" aria-hidden="true">m</span>
                  </div>
                </div>
                <div class="screener-field">
                  <label for="fc-flange">Flange Standard</label>
                  <select id="fc-flange" name="flangeStandard">${flangeOptions}</select>
                </div>
              </div>
            </fieldset>
          </div>

          <p class="rail-basis-note">Basis: <span class="mono">DVS 2207 &middot; DIN 8077 &middot; Darcy-Weisbach</span></p>
        </form>

        <div class="screener-outputs din-sheet" id="fc-outputs" aria-live="polite">
          <div class="din-sheet-header">
            <span class="din-sheet-title">Preliminary Calculation Sheet</span>
            <span class="mono din-sheet-ref" id="fc-sheet-ref">DVS 2207 &middot; DIN 8077</span>
          </div>
          <div class="din-kpi-strip" id="fc-kpi-grid"></div>
          <div class="din-ledger" id="fc-spec-summary"></div>
          <div class="din-gates" id="fc-alerts"></div>
          <div class="screener-action-bar no-print">
            <details class="export-dropdown" id="fc-exports">
              <summary class="btn btn-sm export-dropdown-summary">Export Spec &#9662;</summary>
              <div class="export-menu" role="group" aria-label="Export fabrication calculations">
                <button type="button" class="export-menu-item" data-fc-export="markdown">Copy Markdown Brief</button>
                <button type="button" class="export-menu-item" data-fc-export="csv">Download CSV Spec</button>
                <button type="button" class="export-menu-item" data-fc-export="json">Download JSON Spec</button>
                <button type="button" class="export-menu-item" data-fc-export="hash">Copy Shareable Spec Link</button>
              </div>
            </details>
            <div class="screener-handoff" id="fc-handoff"></div>
          </div>
        </div>
      </div>
    `;

    const noJsHints = container.querySelectorAll("[data-screener-noscript-notice]");
    noJsHints.forEach((node) => {
      node.hidden = true;
    });

    return mountEl;
  }

  function updateWorkbenchView(mountEl, result, siteConfig, mode) {
    const { state, mat, active, stateHash, rfqHandoffUrl } = result;

    // Sync active tab ARIA & panel visibility
    const tabBtns = mountEl.querySelectorAll("[data-fc-tab]");
    tabBtns.forEach((btn) => {
      const isSelected = btn.getAttribute("data-fc-tab") === state.tab;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
      btn.classList.toggle("is-active", isSelected);
    });

    const panels = mountEl.querySelectorAll("[data-fc-panel]");
    panels.forEach((panel) => {
      panel.hidden = panel.getAttribute("data-fc-panel") !== state.tab;
    });

    // Toggle round vs rectangular duct inputs cleanly
    const roundFields = mountEl.querySelectorAll("[data-fc-round-fields]");
    const rectFields = mountEl.querySelectorAll("[data-fc-rect-fields]");
    roundFields.forEach((el) => {
      el.hidden = state.ductShape !== "round";
    });
    rectFields.forEach((el) => {
      el.hidden = state.ductShape !== "rectangular";
    });

    const sheetRef = mountEl.querySelector("#fc-sheet-ref");
    const kpiGrid = mountEl.querySelector("#fc-kpi-grid");
    const specSummary = mountEl.querySelector("#fc-spec-summary");
    const alertsBox = mountEl.querySelector("#fc-alerts");
    const handoffBox = mountEl.querySelector("#fc-handoff");

    if (sheetRef) {
      sheetRef.textContent =
        state.tab === "sheet"
          ? `${mat.code} · DIN 8077 / ISO 11359`
          : state.tab === "weld"
          ? `${mat.code} · DVS 2207-3 / 2207-4`
          : `${active.flangeMeta.shortLabel} · Darcy-Weisbach`;
    }

    if (kpiGrid) {
      if (state.tab === "sheet") {
        const thermalStatus =
          active.estOperatingTempC > mat.maxContinuousTempC
            ? `<span class="status-inline status-danger"><span class="status-dot" aria-hidden="true"></span>OVER LIMIT</span>`
            : active.estOperatingTempC > mat.recommendedScrubberTempC
            ? `<span class="status-inline status-warn"><span class="status-dot" aria-hidden="true"></span>DERATE</span>`
            : `<span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span>PASS</span>`;

        kpiGrid.innerHTML = `
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Total Sheet Mass (${escapeHtml(mat.code)})</span>
            <span class="din-kpi-val">${escapeHtml(formatNumber(active.totalMassKg, 1))} kg</span>
            <span class="din-kpi-sub">${escapeHtml(formatNumber(active.totalMassLb, 1))} lb &middot; ${escapeHtml(active.singleMassKg.toFixed(2))} kg/pc</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Linear Thermal Expansion (ΔL)</span>
            <span class="din-kpi-val">${escapeHtml(active.deltaLMm.toFixed(2))} mm</span>
            <span class="din-kpi-sub">${escapeHtml(active.deltaLIn.toFixed(2))} in &middot; ${escapeHtml(active.deltaLPer10mMm.toFixed(1))} mm / 10 m</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Expansion-Joint Spacing</span>
            <span class="din-kpi-val">~${escapeHtml(active.recommendedJointSpacingM.toFixed(1))} m</span>
            <span class="din-kpi-sub">Caps axial stroke &le;25 mm</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Thermal Ceiling</span>
            <span class="din-kpi-val">${escapeHtml(formatNumber(active.estOperatingTempC, 0))} °C</span>
            <span class="din-kpi-sub">${thermalStatus} (max ${escapeHtml(String(mat.maxContinuousTempC))} °C)</span>
          </div>
        `;
      } else if (state.tab === "weld") {
        const rodStatus = active.isThermosetFrp
          ? `<span class="status-inline status-warn"><span class="status-dot" aria-hidden="true"></span>FRP LAYUP</span>`
          : `<span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span>DVS 2207</span>`;

        kpiGrid.innerHTML = `
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Gross Welding Rod (+15%)</span>
            <span class="din-kpi-val">${active.isThermosetFrp ? "N/A (FRP)" : `${escapeHtml(active.grossRodKg.toFixed(2))} kg`}</span>
            <span class="din-kpi-sub">${active.isThermosetFrp ? "Secondary resin lay-up" : `${escapeHtml(active.grossRodLb.toFixed(2))} lb &middot; ${escapeHtml(active.rodKgPerM.toFixed(3))} kg/m`}</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">DVS 2207 Temperature Band</span>
            <span class="din-kpi-val">${escapeHtml(mat.extrusionWeldTempC)}</span>
            <span class="din-kpi-sub">Hot-gas WF: ${escapeHtml(mat.hotGasWeldTempC)}</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Weld Factor f<sub>s</sub></span>
            <span class="din-kpi-val">${escapeHtml(String(mat.weldFactorFs ?? "Layup"))}</span>
            <span class="din-kpi-sub">${rodStatus}</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Joint Bevel Geometry</span>
            <span class="din-kpi-val">${escapeHtml(active.joint.shortLabel)}</span>
            <span class="din-kpi-sub">Plate s = ${escapeHtml(String(active.thicknessMm))} mm</span>
          </div>
        `;
      } else {
        const velStatus =
          active.velocityMs > 16
            ? `<span class="status-inline status-danger"><span class="status-dot" aria-hidden="true"></span>HIGH &gt;16 m/s</span>`
            : active.velocityMs < 7
            ? `<span class="status-inline status-warn"><span class="status-dot" aria-hidden="true"></span>LOW &lt;7 m/s</span>`
            : `<span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span>OPTIMAL</span>`;
        const shipStatusClass =
          active.shippingBadgeClass === "badge-danger"
            ? "status-danger"
            : active.shippingBadgeClass === "badge-warn"
            ? "status-warn"
            : "status-ok";

        kpiGrid.innerHTML = `
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Normalized Airflow</span>
            <span class="din-kpi-val">${escapeHtml(formatNumber(active.flowM3h, 0))} m³/h</span>
            <span class="din-kpi-sub">${escapeHtml(formatNumber(active.flowCfm, 0))} CFM &middot; ${escapeHtml(active.sizeLabel)}</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Transport Velocity</span>
            <span class="din-kpi-val">${escapeHtml(active.velocityMs.toFixed(2))} m/s</span>
            <span class="din-kpi-sub">${velStatus} (${escapeHtml(formatNumber(active.velocityFpm, 0))} FPM)</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">Darcy-Weisbach Friction Loss</span>
            <span class="din-kpi-val">${escapeHtml(active.dpPerMeterPa.toFixed(2))} Pa/m</span>
            <span class="din-kpi-sub">${escapeHtml(String(state.ductRunM))} m run: ${escapeHtml(formatNumber(active.totalDpPa, 0))} Pa</span>
          </div>
          <div class="din-kpi-cell">
            <span class="din-kpi-label">40HQ Logistics Envelope</span>
            <span class="din-kpi-val din-kpi-val-sm"><span class="status-inline ${shipStatusClass}"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(active.shippingHeadline)}</span></span>
            <span class="din-kpi-sub">Ideal DN: ~DN${escapeHtml(formatNumber(active.idealDiaMm, 0))}</span>
          </div>
        `;
      }
    }

    if (specSummary) {
      if (state.tab === "sheet") {
        specSummary.innerHTML = `
          <table class="din-ledger-table">
            <thead><tr><th>Parameter</th><th class="col-num">Calculated Value</th><th>Code / Basis</th></tr></thead>
            <tbody>
              <tr><td>Total Plate Area &amp; Density</td><td data-num>${escapeHtml(active.totalAreaM2.toFixed(2))} m² &middot; ${escapeHtml(String(mat.densityGcm3))} g/cm³</td><td>DIN 8077 / ISO 1183</td></tr>
              <tr><td>CLTE Coefficient (&alpha;)</td><td data-num>${escapeHtml(String(mat.clteMmPerMK))} mm/m·K</td><td>ISO 11359-2</td></tr>
              <tr><td>Flame &amp; Cleanroom Rating</td><td data-num>${escapeHtml(mat.flameRating)}</td><td>UL94 / DIN 4102 / FM 4910</td></tr>
              <tr><td>Scrubber Wet Service Limit</td><td data-num>&le; ${escapeHtml(String(mat.recommendedScrubberTempC))} °C</td><td>Continuous wet structural duty</td></tr>
              <tr><td>Key Engineering Limitation</td><td colspan="2">${escapeHtml(mat.keyLimitation || "Verify chemical & thermal stress limits.")} <a href="${escapeHtml(siteConfig.basePath)}/methodology/#sizing-basis-heading">ISO/TR 10358 Basis &rarr;</a></td></tr>
            </tbody>
          </table>
        `;
      } else if (state.tab === "weld") {
        specSummary.innerHTML = `
          <table class="din-ledger-table">
            <thead><tr><th>Parameter</th><th class="col-num">Specification</th><th>Code / Basis</th></tr></thead>
            <tbody>
              <tr><td>Recommended Process</td><td data-num>${escapeHtml(active.recommendedMethod)}</td><td>DVS 2207-3 / 2207-4</td></tr>
              <tr><td>Welding Rod Spec &amp; Net Fill</td><td data-num>${active.isThermosetFrp ? "Secondary lay-up" : `${escapeHtml(active.netRodKg.toFixed(2))} kg net`}</td><td>${escapeHtml(active.rodSpec)}</td></tr>
              <tr><td>Joint Groove Preparation</td><td colspan="2">${escapeHtml(active.joint.geometryNote)}</td></tr>
              <tr><td>Spark / Leak QA Gate</td><td colspan="2">${escapeHtml(active.sparkTestQa)}</td></tr>
              <tr><td>Mandatory Shop Controls</td><td colspan="2">Matched virgin MFR (&Delta;MFR &le; 0.3 g/10 min), oxide scraping &lt;30 min, 24h hydrostatic FAT</td></tr>
            </tbody>
          </table>
        `;
      } else {
        specSummary.innerHTML = `
          <table class="din-ledger-table">
            <thead><tr><th>Parameter</th><th class="col-num">Calculated Value</th><th>Code / Basis</th></tr></thead>
            <tbody>
              <tr><td>Friction Loss (Metric / Imperial)</td><td data-num>${escapeHtml(active.dpPerMeterMmWc.toFixed(2))} mm WC/m</td><td>Total: ${escapeHtml(active.totalDpMmWc.toFixed(1))} mm WC / ${escapeHtml(active.totalDpInWg.toFixed(2))} in. WG</td></tr>
              <tr><td>Matched Flange (${escapeHtml(active.flangeMeta.shortLabel)})</td><td colspan="2">${escapeHtml(active.flangeSpecText)}</td></tr>
              <tr><td>Fabrication Breakpoint</td><td colspan="2">${escapeHtml(active.fabricationMethod)}</td></tr>
              <tr><td>40HQ Shipping Guidance</td><td colspan="2">${escapeHtml(active.shippingDetail)}</td></tr>
              <tr><td>System Fitting Allowance</td><td colspan="2">Straight-run loss only; add 30–60% fitting &Delta;P before sizing centrifugal blower</td></tr>
            </tbody>
          </table>
        `;
      }
    }

    if (alertsBox) {
      if (!active.alerts.length) {
        alertsBox.innerHTML = `
          <div class="din-gate-row din-gate-ok">
            <span class="status-inline status-ok"><span class="status-dot" aria-hidden="true"></span><strong>Screening Clear</strong></span>
            <span>All parameters sit within conservative DVS 2207 / DIN limits. Confirm reagent compatibility per <a href="${escapeHtml(siteConfig.basePath)}/methodology/#sizing-basis-heading">ISO/TR 10358 &amp; DVS 2205-1 Supplement 1</a>.</span>
          </div>
        `;
      } else {
        alertsBox.innerHTML = active.alerts
          .map((alert) => {
            const sev =
              alert.severity === "danger"
                ? { row: "din-gate-danger", dot: "status-danger" }
                : alert.severity === "warn"
                ? { row: "din-gate-warn", dot: "status-warn" }
                : { row: "din-gate-info", dot: "status-info" };
            return `
              <div class="din-gate-row ${sev.row}">
                <span class="status-inline ${sev.dot}"><span class="status-dot" aria-hidden="true"></span><strong>${escapeHtml(alert.title)}</strong></span>
                <span>${escapeHtml(alert.detail)}</span>
              </div>
            `;
          })
          .join("");
      }
    }

    if (handoffBox) {
      const domainLabel = String(siteConfig.publisher.divisionDomain || "plastic-xc.com").replace(
        /^https?:\/\//i,
        ""
      );
      const compactFullLink =
        mode === "compact"
          ? `<a class="relay-text-link" href="${escapeHtml(
              `${siteConfig.basePath}/standards/#${stateHash}`
            )}">Full Standards &amp; Flanges &rarr;</a>`
          : "";

      handoffBox.innerHTML = `
        <div class="screener-handoff-copy">
          <span>Transfers your calculated duty parameters directly into the XICHENG engineering RFQ form on <strong>${escapeHtml(domainLabel)}</strong>.</span>
        </div>
        <div class="screener-handoff-cta">
          ${compactFullLink}
          <a class="btn btn-primary" href="${escapeHtml(
            rfqHandoffUrl
          )}" target="_blank" rel="noopener">Request Engineering Review &rarr;</a>
        </div>
      `;
    }
  }

  async function initFabricationWorkbench(siteConfig) {
    const container =
      document.getElementById("geo-fabrication-screener") ||
      document.getElementById("geo-compliance-screener");
    if (!container) return;

    const dataset = await loadMaterialsDataset(siteConfig);
    if (!dataset || !dataset.materials.length) return;

    const mode = (container.dataset.screenerMode || "full").toLowerCase();
    const mountEl = renderWorkbenchShell(container, dataset, mode);

    const sheetMatEl = mountEl.querySelector("#fc-sheet-mat");
    const lengthEl = mountEl.querySelector("#fc-length");
    const widthEl = mountEl.querySelector("#fc-width");
    const thicknessEl = mountEl.querySelector("#fc-thickness");
    const qtyEl = mountEl.querySelector("#fc-qty");
    const dtEl = mountEl.querySelector("#fc-dt");

    const weldMatEl = mountEl.querySelector("#fc-weld-mat");
    const weldThickEl = mountEl.querySelector("#fc-weld-t");
    const weldLenEl = mountEl.querySelector("#fc-weld-len");
    const jointEl = mountEl.querySelector("#fc-joint");

    const flowEl = mountEl.querySelector("#fc-flow");
    const unitEl = mountEl.querySelector("#fc-unit");
    const shapeEl = mountEl.querySelector("#fc-shape");
    const dnEl = mountEl.querySelector("#fc-dn");
    const rwEl = mountEl.querySelector("#fc-rw");
    const rhEl = mountEl.querySelector("#fc-rh");
    const runEl = mountEl.querySelector("#fc-run");
    const flangeEl = mountEl.querySelector("#fc-flange");
    const resetBtn = mountEl.querySelector("#fc-reset-btn");

    let activeTab = "sheet";
    let currentResult = null;

    function applyStateToInputs(state) {
      activeTab = state.tab;
      if (sheetMatEl) sheetMatEl.value = state.material;
      if (weldMatEl) weldMatEl.value = state.material;
      if (lengthEl) lengthEl.value = String(state.lengthMm);
      if (widthEl) widthEl.value = String(state.widthMm);
      if (thicknessEl) thicknessEl.value = String(state.thicknessMm);
      if (qtyEl) qtyEl.value = String(state.quantity);
      if (dtEl) dtEl.value = String(state.deltaTC);

      if (weldThickEl) weldThickEl.value = String(state.weldThicknessMm);
      if (weldLenEl) weldLenEl.value = String(state.weldLengthM);
      if (jointEl) jointEl.value = state.jointType;

      if (flowEl) flowEl.value = String(state.airflow);
      if (unitEl) unitEl.value = state.airflowUnit;
      if (shapeEl) shapeEl.value = state.ductShape;
      if (dnEl) dnEl.value = String(state.ductDnMm);
      if (rwEl) rwEl.value = String(state.rectWidthMm);
      if (rhEl) rhEl.value = String(state.rectHeightMm);
      if (runEl) runEl.value = String(state.ductRunM);
      if (flangeEl) flangeEl.value = state.flangeStandard;
    }

    function readStateFromInputs() {
      const matCode =
        activeTab === "weld"
          ? weldMatEl
            ? weldMatEl.value
            : siteConfig.screenerDefaults.material
          : sheetMatEl
          ? sheetMatEl.value
          : siteConfig.screenerDefaults.material;

      return sanitizeWorkbenchState(
        {
          tab: activeTab,
          material: matCode,
          lengthMm: lengthEl ? lengthEl.value : siteConfig.screenerDefaults.lengthMm,
          widthMm: widthEl ? widthEl.value : siteConfig.screenerDefaults.widthMm,
          thicknessMm: thicknessEl ? thicknessEl.value : siteConfig.screenerDefaults.thicknessMm,
          quantity: qtyEl ? qtyEl.value : siteConfig.screenerDefaults.quantity,
          deltaTC: dtEl ? dtEl.value : siteConfig.screenerDefaults.deltaTC,
          weldThicknessMm: weldThickEl ? weldThickEl.value : siteConfig.screenerDefaults.thicknessMm,
          weldLengthM: weldLenEl ? weldLenEl.value : siteConfig.screenerDefaults.weldLengthM,
          jointType: jointEl ? jointEl.value : siteConfig.screenerDefaults.jointType,
          airflow: flowEl ? flowEl.value : siteConfig.screenerDefaults.airflow,
          airflowUnit: unitEl ? unitEl.value : siteConfig.screenerDefaults.airflowUnit,
          ductShape: shapeEl ? shapeEl.value : siteConfig.screenerDefaults.ductShape,
          ductDnMm: dnEl ? dnEl.value : siteConfig.screenerDefaults.ductDnMm,
          rectWidthMm: rwEl ? rwEl.value : siteConfig.screenerDefaults.rectWidthMm,
          rectHeightMm: rhEl ? rhEl.value : siteConfig.screenerDefaults.rectHeightMm,
          ductRunM: runEl ? runEl.value : siteConfig.screenerDefaults.ductRunM,
          flangeStandard: flangeEl ? flangeEl.value : siteConfig.screenerDefaults.flangeStandard,
        },
        dataset,
        siteConfig.screenerDefaults
      );
    }

    function recompute() {
      const state = readStateFromInputs();
      currentResult = evaluateWorkbench(state, dataset, siteConfig);
      updateWorkbenchView(mountEl, currentResult, siteConfig, mode);
    }

    // Keep material dropdown synced between Mode 1 and Mode 2
    if (sheetMatEl && weldMatEl) {
      sheetMatEl.addEventListener("change", () => {
        weldMatEl.value = sheetMatEl.value;
      });
      weldMatEl.addEventListener("change", () => {
        sheetMatEl.value = weldMatEl.value;
      });
    }

    // Accessible tab switching + arrow key navigation
    const tabList = mountEl.querySelector(".screener-tabs");
    const tabOrder = Object.keys(TAB_META);
    if (tabList) {
      tabList.addEventListener("click", (evt) => {
        const btn = evt.target && evt.target.closest("[data-fc-tab]");
        if (!btn) return;
        const nextTab = btn.getAttribute("data-fc-tab");
        if (!TAB_META[nextTab]) return;
        activeTab = nextTab;
        recompute();
      });

      tabList.addEventListener("keydown", (evt) => {
        const currentBtn = evt.target && evt.target.closest("[data-fc-tab]");
        if (!currentBtn) return;
        const idx = tabOrder.indexOf(currentBtn.getAttribute("data-fc-tab"));
        if (idx < 0) return;

        let nextIdx = -1;
        if (evt.key === "ArrowRight") nextIdx = (idx + 1) % tabOrder.length;
        else if (evt.key === "ArrowLeft") nextIdx = (idx - 1 + tabOrder.length) % tabOrder.length;
        else if (evt.key === "Home") nextIdx = 0;
        else if (evt.key === "End") nextIdx = tabOrder.length - 1;

        if (nextIdx >= 0) {
          evt.preventDefault();
          activeTab = tabOrder[nextIdx];
          recompute();
          const nextBtn = mountEl.querySelector(`[data-fc-tab="${activeTab}"]`);
          if (nextBtn) nextBtn.focus();
        }
      });
    }

    // Restore from #hash if present, else use siteConfig.screenerDefaults
    const initialHash = parseHashParams(window.location.hash);
    const initialState = sanitizeWorkbenchState(
      initialHash || siteConfig.screenerDefaults,
      dataset,
      siteConfig.screenerDefaults
    );
    applyStateToInputs(initialState);
    recompute();
    if (initialHash && typeof container.scrollIntoView === "function") {
      try {
        container.scrollIntoView({ behavior: "auto", block: "start" });
      } catch {
        // Ignore scroll errors
      }
    }

    // Live recalculation on input/change
    const form = mountEl.querySelector("#geo-fabrication-form");
    if (form) {
      form.addEventListener("input", recompute);
      form.addEventListener("change", recompute);
      form.addEventListener("submit", (evt) => {
        evt.preventDefault();
        recompute();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const defaultState = sanitizeWorkbenchState(
          Object.assign({}, siteConfig.screenerDefaults, { tab: activeTab }),
          dataset,
          siteConfig.screenerDefaults
        );
        applyStateToInputs(defaultState);
        recompute();
        announceStatus("Fabrication calculator inputs reset to defaults.");
      });
    }

    window.addEventListener("hashchange", () => {
      const parsed = parseHashParams(window.location.hash);
      if (!parsed) return;
      const nextState = sanitizeWorkbenchState(parsed, dataset, siteConfig.screenerDefaults);
      applyStateToInputs(nextState);
      recompute();
      announceStatus("Fabrication parameters restored from URL hash.");
    });

    // Zero-login export buttons
    const exportsWrap = mountEl.querySelector("#fc-exports");
    if (exportsWrap) {
      exportsWrap.addEventListener("click", async (evt) => {
        const btn = evt.target && evt.target.closest("[data-fc-export]");
        if (!btn || !currentResult) return;

        const kind = btn.getAttribute("data-fc-export");
        const safeMode = currentResult.state.tab;
        const safeMat = currentResult.mat.code.toLowerCase().replace(/[^a-z0-9]+/g, "-");

        if (kind === "markdown") {
          const md = buildMarkdownExport(currentResult, siteConfig);
          const ok = await copyToClipboard(md);
          if (ok) {
            flashButtonFeedback(btn, "Copied Markdown!");
            announceStatus("Copied Markdown engineering brief to clipboard.");
          }
        } else if (kind === "csv") {
          const csv = buildCsvExport(currentResult, siteConfig);
          downloadTextFile(
            `fabrication-${safeMode}-${safeMat}.csv`,
            csv,
            "text/csv;charset=utf-8"
          );
          flashButtonFeedback(btn, "CSV Downloaded");
          announceStatus("Downloaded CSV fabrication specification.");
        } else if (kind === "json") {
          const json = buildJsonExport(currentResult, siteConfig);
          downloadTextFile(
            `fabrication-${safeMode}-${safeMat}.json`,
            json,
            "application/json;charset=utf-8"
          );
          flashButtonFeedback(btn, "JSON Downloaded");
          announceStatus("Downloaded JSON fabrication specification.");
        } else if (kind === "hash") {
          try {
            if (window.history && typeof window.history.replaceState === "function") {
              window.history.replaceState(null, "", `#${currentResult.stateHash}`);
            }
          } catch {
            // Safe ignore on restricted origins
          }
          const ok = await copyToClipboard(currentResult.shareableUrl);
          if (ok) {
            flashButtonFeedback(btn, "Copied Spec Link!");
            announceStatus("Copied shareable specification link to clipboard.");
          }
        }
      });
    }
  }

  // =========================================================================
  // 2. Global Instant Table Filter ([data-table-filter])
  // =========================================================================

  function resolveTargetTable(inputEl) {
    const rawTarget = (inputEl.getAttribute("data-table-filter") || "").trim();
    if (rawTarget) {
      const byId = document.getElementById(rawTarget.replace(/^#/, ""));
      if (byId && byId.tagName === "TABLE") return byId;
      try {
        const bySelector = document.querySelector(rawTarget);
        if (bySelector && bySelector.tagName === "TABLE") return bySelector;
      } catch {
        // Ignore invalid CSS selector
      }
    }
    const scope = inputEl.closest("section, .section, main") || document;
    return scope.querySelector("table");
  }

  function initTableFilters() {
    const inputs = document.querySelectorAll("input[data-table-filter]");
    if (!inputs.length) return;

    inputs.forEach((input) => {
      const table = resolveTargetTable(input);
      if (!table || !table.tBodies || !table.tBodies.length) return;

      const tbody = table.tBodies[0];
      const dataRows = Array.from(tbody.querySelectorAll("tr")).filter(
        (tr) => !tr.classList.contains("table-filter-empty")
      );
      const total = dataRows.length;
      if (!total) return;

      const tableId = table.id || "";
      const countEl =
        (tableId && document.querySelector(`[data-table-count="${CSS.escape(tableId)}"]`)) ||
        (input.closest(".table-filter-bar") &&
          input.closest(".table-filter-bar").querySelector("[data-table-count]")) ||
        null;

      const colCount =
        (table.tHead && table.tHead.rows[0] && table.tHead.rows[0].cells.length) ||
        (dataRows[0] && dataRows[0].cells.length) ||
        1;

      let emptyRow = tbody.querySelector("tr.table-filter-empty");
      if (!emptyRow) {
        emptyRow = document.createElement("tr");
        emptyRow.className = "table-filter-empty";
        emptyRow.hidden = true;
        const td = document.createElement("td");
        td.colSpan = colCount;
        td.style.textAlign = "center";
        td.style.padding = "1.25rem";
        td.style.color = "var(--ink-muted)";
        td.textContent = "No matching rows found. Clear the filter to view all entries.";
        emptyRow.appendChild(td);
        tbody.appendChild(emptyRow);
      }

      const applyFilter = () => {
        const query = input.value.trim().toLowerCase();
        const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
        let visibleCount = 0;

        dataRows.forEach((row) => {
          if (!tokens.length) {
            row.hidden = false;
            visibleCount += 1;
            return;
          }
          const haystack = `${row.getAttribute("data-search") || ""} ${
            row.textContent || ""
          }`.toLowerCase();
          const matched = tokens.every((tok) => haystack.includes(tok));
          row.hidden = !matched;
          if (matched) visibleCount += 1;
        });

        emptyRow.hidden = visibleCount > 0;
        if (countEl) {
          countEl.textContent =
            visibleCount === total
              ? `Showing all ${total} entries`
              : `Showing ${visibleCount} of ${total} entries`;
        }
      };

      input.addEventListener("input", applyFilter);
      input.addEventListener("search", applyFilter);
      input.addEventListener("keydown", (evt) => {
        if (evt.key === "Escape" && input.value) {
          input.value = "";
          applyFilter();
        }
      });

      applyFilter();
    });
  }

  // =========================================================================
  // 3. One-Click Citation Copy ([data-copy-citation])
  // =========================================================================

  function getPageCitationMeta(btn, siteConfig) {
    const h1 = document.querySelector("main h1, article h1, h1");
    const rawTitle =
      btn.getAttribute("data-citation-title") ||
      (h1 && h1.textContent.trim()) ||
      siteConfig.pageTitle ||
      document.title ||
      siteConfig.siteName;

    const url =
      btn.getAttribute("data-citation-url") ||
      siteConfig.pageUrl ||
      (window.location.href ? window.location.href.split("#")[0].split("?")[0] : "");

    const timeEl = document.querySelector("time[datetime]");
    const dateStr =
      btn.getAttribute("data-citation-date") ||
      (timeEl && timeEl.getAttribute("datetime")) ||
      siteConfig.lastUpdated ||
      new Date().toISOString().slice(0, 10);

    const parsedDate = new Date(dateStr);
    const validDate = !Number.isNaN(parsedDate.getTime());
    const year = validDate
      ? String(parsedDate.getUTCFullYear())
      : String(new Date().getUTCFullYear());
    const monthYear = validDate
      ? `${MONTH_NAMES[parsedDate.getUTCMonth()]} ${year}`
      : year;

    const org = siteConfig.publisher.parentOrganization || "XICHENG EP LTD";
    const division = siteConfig.publisher.name || "Flagship Engineering Division";
    const siteName = siteConfig.siteName || "Thermoplastic Fabrication Standards Hub";
    const version = siteConfig.version || "1.0.0";
    const license = siteConfig.license || "CC-BY-4.0";

    const slugSource =
      rawTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "reference";

    return {
      title: rawTitle.replace(/\s+/g, " ").trim(),
      url,
      dateStr,
      year,
      monthYear,
      org,
      division,
      siteName,
      version,
      license,
      bibtexKey: `xicheng_${year}_${slugSource}`,
    };
  }

  function formatCitation(format, meta) {
    switch (format) {
      case "apa":
        return `${meta.org} (${meta.division}). (${meta.year}). ${meta.title} [Technical Reference]. ${meta.siteName}. ${meta.url}`;
      case "ieee":
        return `${meta.org}, "${meta.title}," ${meta.siteName}, ver. ${meta.version}, ${meta.monthYear}. [Online]. Available: ${meta.url}`;
      case "bibtex":
        return [
          `@misc{${meta.bibtexKey},`,
          `  author       = {{${meta.org}}},`,
          `  title        = {{${meta.title}}},`,
          `  howpublished = {${meta.siteName}},`,
          `  year         = {${meta.year}},`,
          `  note         = {Version ${meta.version}, updated ${meta.dateStr}, License: ${meta.license}},`,
          `  url          = {${meta.url}}`,
          `}`,
        ].join("\n");
      case "markdown":
      case "md":
        return `[${meta.title} — ${meta.siteName}](${meta.url})`;
      case "url":
        return meta.url;
      default:
        return `${meta.title} — ${meta.org} (${meta.url})`;
    }
  }

  function initCitationButtons(siteConfig) {
    const buttons = document.querySelectorAll("[data-copy-citation]");
    if (!buttons.length) return;

    buttons.forEach((btn) => {
      btn.addEventListener("click", async () => {
        const format = (btn.getAttribute("data-copy-citation") || "apa").trim().toLowerCase();
        const explicitText = btn.getAttribute("data-citation-text");
        const meta = getPageCitationMeta(btn, siteConfig);
        const text = explicitText || formatCitation(format, meta);

        const ok = await copyToClipboard(text);
        if (ok) {
          const labelMap = {
            apa: "Copied APA!",
            ieee: "Copied IEEE!",
            bibtex: "Copied BibTeX!",
            markdown: "Copied MD!",
            md: "Copied MD!",
            url: "Copied URL!",
          };
          flashButtonFeedback(btn, labelMap[format] || "Copied!");
          announceStatus(`Copied ${format.toUpperCase()} citation to clipboard.`);
        }

        const preview = document.querySelector("[data-citation-preview]");
        if (preview) {
          preview.textContent = text;
        }
      });
    });
  }

  // =========================================================================
  // 4. Accessible FAQ Search & Category Filter (/faq/)
  // =========================================================================

  function initFaqFilter() {
    const faqItems = Array.from(document.querySelectorAll(".faq-item, [data-faq-item]"));
    if (!faqItems.length) return;

    const searchInput =
      document.getElementById("faq-search-input") ||
      document.querySelector("input[data-faq-search]");

    const categoryButtons = Array.from(
      document.querySelectorAll("button[data-faq-category], a[data-faq-category]")
    ).filter((el) => !el.classList.contains("faq-item"));

    const countEl =
      document.getElementById("faq-result-count") ||
      document.querySelector("[data-faq-count]");

    const toggleAllBtn = document.querySelector("[data-faq-toggle-all]");

    const listContainer =
      document.getElementById("faq-list") ||
      document.querySelector(".faq-list") ||
      faqItems[0].parentElement;

    let emptyEl =
      document.getElementById("faq-empty-state") ||
      document.querySelector("[data-faq-empty]");

    if (!emptyEl && listContainer) {
      emptyEl = document.createElement("div");
      emptyEl.id = "faq-empty-state";
      emptyEl.className = "callout callout-info";
      emptyEl.hidden = true;
      emptyEl.innerHTML = `
        <span class="callout-title">No Matching Technical FAQs</span>
        <p style="margin-bottom: 0.6rem;">No FAQ entries matched your current search and category filter.</p>
        <button type="button" class="btn btn-sm" data-faq-reset>Reset FAQ Filters</button>
      `;
      listContainer.insertAdjacentElement("afterend", emptyEl);
    }

    let activeCategory = "all";
    const total = faqItems.length;

    function syncCategoryButtons() {
      categoryButtons.forEach((btn) => {
        const cat = (btn.getAttribute("data-faq-category") || "all").trim().toLowerCase();
        const isSelected = cat === activeCategory;
        btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
        btn.classList.toggle("is-active", isSelected);
      });
    }

    function applyFaqFilter() {
      const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
      const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
      let visible = 0;

      faqItems.forEach((item) => {
        const itemCat = (
          item.getAttribute("data-faq-category") ||
          item.getAttribute("data-category") ||
          ""
        )
          .trim()
          .toLowerCase();

        const catOk =
          activeCategory === "all" || activeCategory === "" || itemCat === activeCategory;

        const haystack = `${item.getAttribute("data-search-text") || ""} ${
          item.getAttribute("data-faq-search") || ""
        } ${item.textContent || ""}`.toLowerCase();
        const queryOk = !tokens.length || tokens.every((tok) => haystack.includes(tok));

        const show = catOk && queryOk;
        item.hidden = !show;
        if (show) {
          visible += 1;
          if (tokens.length) {
            if (item.tagName === "DETAILS") item.open = true;
            const nestedDetails = item.querySelector("details");
            if (nestedDetails) nestedDetails.open = true;
          }
        }
      });

      if (countEl) {
        countEl.textContent =
          visible === total
            ? `Showing all ${total} technical FAQs`
            : `Showing ${visible} of ${total} technical FAQs`;
      }

      if (emptyEl) {
        emptyEl.hidden = visible > 0;
      }
    }

    if (searchInput) {
      searchInput.addEventListener("input", applyFaqFilter);
      searchInput.addEventListener("search", applyFaqFilter);
      searchInput.addEventListener("keydown", (evt) => {
        if (evt.key === "Escape" && searchInput.value) {
          searchInput.value = "";
          applyFaqFilter();
        }
      });
    }

    categoryButtons.forEach((btn) => {
      btn.addEventListener("click", (evt) => {
        if (btn.tagName === "A") evt.preventDefault();
        activeCategory =
          (btn.getAttribute("data-faq-category") || "all").trim().toLowerCase() || "all";
        syncCategoryButtons();
        applyFaqFilter();
      });
    });

    if (emptyEl) {
      emptyEl.addEventListener("click", (evt) => {
        if (!evt.target.closest("[data-faq-reset]")) return;
        activeCategory = "all";
        if (searchInput) searchInput.value = "";
        syncCategoryButtons();
        applyFaqFilter();
        if (searchInput) searchInput.focus();
      });
    }

    if (toggleAllBtn) {
      let expanded = false;
      toggleAllBtn.addEventListener("click", () => {
        expanded = !expanded;
        faqItems.forEach((item) => {
          if (item.hidden) return;
          if (item.tagName === "DETAILS") item.open = expanded;
          item.querySelectorAll("details").forEach((d) => {
            d.open = expanded;
          });
        });
        toggleAllBtn.textContent = expanded ? "Collapse All" : "Expand All";
        toggleAllBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      });
    }

    syncCategoryButtons();
    applyFaqFilter();
  }

  // =========================================================================
  // 5. Optional Print Helper ([data-print-page]) & Popover Auto-Dismiss
  // =========================================================================

  function initPrintButtons() {
    document.addEventListener("click", (evt) => {
      if (!evt.target || !evt.target.closest("[data-print-page]")) return;
      try {
        window.print();
      } catch {
        // Ignore print errors
      }
    });
  }

  function initPopoverDismiss() {
    const selector = "details.export-dropdown[open], details.cite-popover[open], details.mobile-nav-details[open]";
    document.addEventListener("click", (evt) => {
      const openPopovers = document.querySelectorAll(selector);
      openPopovers.forEach((el) => {
        if (!el.contains(evt.target)) {
          el.open = false;
        }
      });
    });
    document.addEventListener("keydown", (evt) => {
      if (evt.key !== "Escape") return;
      document.querySelectorAll(selector).forEach((el) => {
        el.open = false;
      });
    });
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================

  function bootstrap() {
    const siteConfig = getSiteConfig();

    try {
      initTableFilters();
    } catch {
      // Fail silently on non-standard pages
    }

    try {
      initCitationButtons(siteConfig);
    } catch {
      // Fail silently
    }

    try {
      initFaqFilter();
    } catch {
      // Fail silently
    }

    try {
      initPrintButtons();
    } catch {
      // Fail silently
    }

    try {
      initPopoverDismiss();
    } catch {
      // Fail silently
    }

    try {
      initFabricationWorkbench(siteConfig);
    } catch {
      // Fail silently
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
