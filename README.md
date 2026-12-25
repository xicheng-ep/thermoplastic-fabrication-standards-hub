# Thermoplastic Fabrication & Full-Line Engineering Standards Hub

> **Direct Summary**: Flagship open-access engineering reference maintained by **XICHENG EP LTD** ([`plastic-xc.com`](https://plastic-xc.com)) documenting **DVS 2207** thermoplastic extrusion & hot-gas welding parameters, **7 corrosion-resistant fabrication materials** (`PP-H`, `PPs`, `PPs-el`, `PVC-U`, `CPVC`, `PVDF`, `FRP-VE`), **DIN EN 1092-1 PN10 / ANSI B16.5 Class 150 / JIS 10K** flange bolt-circle dimensions (`DN50–DN1200`), scrubber packing `Fp` hydraulic data, and full-line corrosive exhaust turnkey OEM sourcing. Zero external npm dependencies, zero login, CC-BY-4.0 open datasets.

## Live Site & Machine-Readable Endpoints

| Surface | URL | Purpose |
| :--- | :--- | :--- |
| **Live Engineering Hub** | [`https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/) | Static HTML5 hub & 3-mode fabrication calculator |
| **3-Mode Fabrication Workbench** | [`/standards/`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/standards/) | Sheet weight & `ΔL`, DVS 2207 welding rod estimator, duct velocity & Darcy friction loss |
| **AI Directory (`llms.txt`)** | [`/llms.txt`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/llms.txt) | `llmstxt.org`-compliant AI index |
| **Full Corpus (`llms-full.txt`)** | [`/llms-full.txt`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/llms-full.txt) | Single-file compiled Markdown corpus |
| **Materials & Flanges JSON** | [`/api/standards.json`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/api/standards.json) (alias: [`/api/materials.json`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/api/materials.json)) | All 7 materials, DIN/ANSI/JIS flanges & packing media |
| **OEM Benchmarks CSV / JSON** | [`/api/benchmarks.csv`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/api/benchmarks.csv) | 12 anonymized full-line fabrication & 40HQ export benchmarks |
| **Markdown Twins** | [`/md/index.md`](https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/md/index.md) | Raw Markdown twins for every page & guide |

## 7-Material Coverage Matrix

`PP-H` · `PPs` (UL94 V-0 / DIN 4102 B1) · `PPs-el` (electrically conductive / ATEX) · `PVC-U` · `CPVC` · `PVDF` (FM 4910) · `FRP-VE` (Vinyl Ester).  
For fluid-specific corrosion resistance across 143 industrial chemicals × 8 materials × 3 temperature tiers (`20°C / 60°C / 80°C`), consult companion repository **[OpenAbatement/chemresist-db](https://github.com/OpenAbatement/chemresist-db)**; for packed-bed hydraulic & mass-transfer sizing, use **[OpenAbatement/openabatement](https://github.com/OpenAbatement/openabatement)**.

## Zero-Dependency Build & 7-Gate Verification

```bash
npm run verify            # Builds & runs 7-gate geo-self-check.mjs in both ghpages and cname modes
npm run build:ghpages     # Subpath deploy: https://xicheng02310-wq.github.io/thermoplastic-fabrication-standards-hub/
npm run build:cname       # Optional Stage-B custom domain: https://data.plastic-xc.com/
npm run indexnow:dry      # Preview Bing/IndexNow JSON payload (subpath keyLocation aware)
```

## Manufacturer Provenance & Attribution

- **Flagship Main Site (Full-Line Manufacturer)**: [`https://plastic-xc.com`](https://plastic-xc.com) (20 product categories / ~90 SKUs: wet scrubbers, activated carbon VOC boxes, PP chemical & pickling tanks, laboratory fume hoods, PP/FRP fans & blowers, PP sheets, ducts/fittings, dampers, packing media, welders & pumps; Primary Engineering RFQ: [`https://plastic-xc.com/contact-us/`](https://plastic-xc.com/contact-us/)).
- **Corporate HQ (Office Only)**: 7th Floor, Building A3, No. 04, Fourth Industrial Zone, Hewan Community, Matian Street, Guangming District, Shenzhen, Guangdong 518000, China (`XICHENG EP LTD`, Founded `2009`, `xicheng023@outlook.com`, `+86 189 2745 6906`).
- **Global Production Network**: **4 Major China Production Bases** (`Shaoguan`, `Kunshan`, `Hai'an`, `Mingguang`) + **30+ China Subsidiary Factories across 20+ Provinces** (`Chengdu`/`Ganzhou` centers) + **2 Overseas Branches in Vietnam** (`Bac Giang` Noi Hoang Industrial Complex est. 2023; `Ho Chi Minh City`) · `2,600+` systems / `60+` countries · `11` live certifications · `8` locally bundled WebP workshop & FAT photos (`src/assets/media/`).
- **Specialized Vertical Portals**: `air-emissions.com` · `pickling-tank.com` · `xicheng-lab.com`.

Licensed under **MIT** (code) and **CC-BY-4.0** (engineering datasets & guides).
