# Deployment — Cloudflare Pages

Target: static hosting of the production build at `historyatlas.net`.

## Prerequisites

- A Cloudflare account with access to the `historyatlas.net` zone.
- `VITE_CESIUM_ION_TOKEN` value (Ion dashboard). Rotate the legacy token
  first if not already done (see `docs/DECISION_LOG.md` D-015) — it was
  exposed historically.
- Node 20+ locally for the build.

## Build

```bash
npm install
npm run build     # emits dist/ (index.html, assets/, cesium/, data/, public files)
npm run preview   # local smoke test on http://localhost:4173
```

The build is fully static; no server runtime is required.

## Create the Pages project

1. Cloudflare dashboard → Workers & Pages → Create → Pages → **Upload
   assets** or connect the Git repository (recommended: Git integration,
   production branch `main`).
2. Build settings:
   - Framework preset: None
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable (Production and Preview):
     `VITE_CESIUM_ION_TOKEN = <token>` — set as **encrypted**; never
     commit it. The app renders without it (solid-color base globe), but
     satellite imagery requires it.
3. Deploy. The `*.pages.dev` URL is live immediately.

## Custom domain

1. Pages project → Custom domains → Set up a custom domain →
   `historyatlas.net`, then add `www.historyatlas.net` → redirect to apex.
2. If the zone is on Cloudflare, both DNS records are created automatically.
   HTTPS certificates are issued automatically.

To redirect `www.historyatlas.net` → `historyatlas.net`:

1. Cloudflare dashboard → **Rules** → **Bulk Redirects**
2. Create a bulk redirect rule: source `www.historyatlas.net/*` → target
   `https://historyatlas.net/` + path, status 301, preserve query string.

## Caching

`public/_headers` (copied verbatim into `dist/`) sets:

- `/cesium/*` — `max-age=31536000, immutable` (versioned with the pinned
  Cesium dependency; content never changes without a version bump).
- `/data/*` — `max-age=3600` (dataset updates should propagate within an
  hour).

Hashed bundle files under `/assets/` get immutable caching from Pages
defaults — no override needed.

## Rollback

- Git integration: revert the commit on `main` and let Pages rebuild.
- Upload mode: redeploy a previous `dist/` from the project's deployment
  history (each deployment is retained and restorable in one click).

## Pre-launch checklist (CEO actions)

- [ ] Rotate the Cesium Ion token and set it as the Pages env var.
- [ ] Confirm the dataset license line in the About panel
      (currently CC-BY 4.0 / aourednik historical-basemaps — verify).
- [ ] Attach `historyatlas.net` + `www` and verify HTTPS.
- [ ] Decide on analytics (flag `VITE_ANALYTICS_ID` exists, provider not
      wired).

## Current production state (2026-12-11)

- Pages project: **`history-atlas`** → `history-atlas-7x8.pages.dev`, custom domains
  `historyatlas.net` and `www.historyatlas.net`.
- The project has **no Git integration** (`source: null` via the Pages API) and every deployment
  ever made is `deployment_trigger.type = "ad_hoc"`, i.e. an upload from `wrangler pages deploy`.
  **Pushing to `origin/main` does not deploy anything** — the deployment step is always the command
  below, run from the working tree whose build is being published.
- The Korea-1500 pilot + unnamed-overlay fallback (D-072) were published with a **direct
  upload of the working-tree build**, because the app work was uncommitted:

```bash
npm run build
npx wrangler pages deploy dist --project-name=history-atlas --branch=main --commit-dirty=true
```

  - deployment `230bd534-5a72-402f-a139-373fba541871`, environment Production, branch `main`,
    recorded source `cdd74d3` (dirty), 5,943 files uploaded, live assets
    `assets/index-D2I37CPU.js` + `assets/index-Ce39j5dO.css` (byte-identical to the local build).
  - The upload therefore contains the whole uncommitted working tree, not only the pilot
    (≈1,111 changed lines across `src/app.ts`, `src/ui/knowledgePanel.ts`, `src/styles/main.css`,
    `src/ui/yearSelector.ts`, `vite.config.ts`, plus data under `data/` copied into `dist/`).

- After the backlog commit (`bbe3cf6`) the same `dist/` was re-uploaded as deployment `65ebe4e4`,
  which the CLI records as a clean build of `bbe3cf6`; file content was unchanged ("0 files
  uploaded"), so the published bundle hash did not change.

Note for future work: because deployment is manual, **a fixes-only push changes nothing on
`historyatlas.net` until `wrangler pages deploy` runs**. If a Git-integrated pipeline is wanted
later, attach the repository in the dashboard (Pages → history-atlas → Settings → Builds &
deployments) — then the committed runtime data (see D-074) is already sufficient for the build.

Rollback: `npx wrangler pages deployment list --project-name=history-atlas`, then roll back to an
earlier Production deployment in the Cloudflare dashboard (Pages → history-atlas → Deployments).

