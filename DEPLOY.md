# Deploying unni-echoes

Heartbound Realms: Echoes is its own Cloudflare Pages project at
`https://echoes.cybeia.com`, one of the Storybook Games. Its subsite never appears in the
family nav; the single `{{FLAGSHIP_LABEL}}` nav entry leads to the
`https://world.cybeia.com/games/` shelf that lists every Storybook Game.
The URL lives in `shared/sites.json`; nothing here hardcodes it.

## Cloudflare Pages settings

| Setting | Value |
| --- | --- |
| Project | `unni-echoes` (Direct Uploads, like `unni-heartboundrealms`) |
| Root directory | `sites/echoes` |
| Build command | `node build.js` |
| Output directory | `dist` |
| Node | 22 or newer |
| Production branch | `main` |
| Custom domain | `echoes.cybeia.com` (CNAME, proxied, in the `cybeia.com` zone) |

`.github/workflows/deploy-echoes.yml` builds `sites/echoes` and deploys `dist`
with Wrangler using the same `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
secrets as the other Direct Uploads workflows. It triggers on changes to
`sites/echoes/**`, `sites/games/src/feedback-hub/**`, `shared/**` and itself.

**Done on 2026-12-21 via the Cloudflare MCP session (which has account and
Pages permissions):** the `unni-echoes` Pages project was created as a Direct
Uploads project with production branch `main`, the `echoes.cybeia.com` custom
domain was attached, and a proxied CNAME `echoes.cybeia.com` ->
`unni-echoes.pages.dev` was added to the `cybeia.com` zone (matching the
existing `heartboundrealms.cybeia.com` record). The domain was still
`pending` verification when the CNAME was added; give it a few minutes to
become `active`.

**A note on credentials:** the `cf` CLI in this environment uses the
`CLOUDFLARE_API_TOKEN` environment variable (a harness-injected, narrowly
scoped token). `cf auth whoami` reports `accounts: []` and `cf pages list`
returns 403, so do not use that token for Pages work. It is not the repo's
`CLOUDFLARE_API_TOKEN` GitHub secret used by the deploy workflows. The
Cloudflare MCP session is the credential with the account scope. Never commit
either token.

**Deployed on 2026-12-21:** `wrangler pages deploy sites/echoes/dist
--project-name=unni-echoes --branch=main` first uploaded 110 files
(https://9c2b7d83.unni-echoes.pages.dev), then a second deploy carried the
SEO/docs/gutter refresh (10 new files of 112 at
https://03e4117b.unni-echoes.pages.dev, then an identical-content redeploy;
latest production deployment https://64eff444.unni-echoes.pages.dev, also
https://unni-echoes.pages.dev). The `echoes.cybeia.com` custom domain is
`active` with verification and TLS validation both `active`; its proxied
CNAME points at `unni-echoes.pages.dev`. The `cybeia.com` zone challenges
non-browser clients, so curl/headless checks of the custom domain return 403;
the pages.dev deployment was verified in Chromium instead: all seven URLs
return 200 at desktop and phone widths, the feedback hub and Ko-fi links are
present, every top-level gutter measures exactly 24px / 16px, and `/play/`
opens the village with zero console or page errors.

Wrangler has an OAuth login stored in its config with the `pages (write)`
scope. To deploy again from this machine, unset the harness-injected
`CLOUDFLARE_API_TOKEN` first so Wrangler uses OAuth:

```powershell
Remove-Item Env:CLOUDFLARE_API_TOKEN
npx wrangler pages deploy sites/echoes/dist --project-name=unni-echoes --branch=main
```

Pushing to `main` will also let `.github/workflows/deploy-echoes.yml` deploy
with the repo secret. An optional Cloudflare Web Analytics token can be added
to `shared/sites.json` under `analytics.echoes` later; verify only checks the
beacon when a token exists.

## What `node build.js` does

1. Reads and validates `data/stages.json` (the record of the twelve attached
   ZIP stages) and renders `updates/`, `notes/` and `stages/` from it.
2. Calls the shared builder for `src/` pages, so every page gets the family
   nav, Ko-fi footer, theme controls, consent and analytics from `shared/`.
3. Copies `sites/games/src/feedback-hub/{feedback-hub.css,feedback-hub.js}`
   into `dist/feedback-hub/` and initializes the hub on every page with the
   game id `echoes`, version `3.2.0`, the free aggregate endpoint and the Ko-fi
   URL from shared config.
4. Copies the committed static game in `game/` to `dist/play/`, then injects
   the same feedback hub, `echoes-metrics.js` (local plays/time and anonymous
   funnel events) and the endpoint into that complete document.

`site.json` sets `verifySkip: ["play/"]` because the game is a complete HTML
document with its own shell. No `node_modules`, lockfiles, API keys or secrets
are needed at build or runtime.

## Where the playable build came from

`game/` is the Vite production output of the latest attached stage,
`heartbound-local-starter-h.zip` (tab title "Heartbound Realms 3.2.0 (research
tree)"). Build-time toolchain used once in a temporary workspace: React 19.3.1,
Vite 8.4.4 (installed as 8.4.5), TypeScript, Tailwind CSS 4.3.5,
`lucide-react` 1.94.0 and `@vitejs/plugin-react` / `@tailwindcss/vite`. The
starter references the same 74 sprite sheets and one MP3 as the earlier
builds, so the already-converted WebP set from `game/assets` was copied into
`public/assets` and the asset URLs in `src/constants.ts` (plus the two dynamic
`.png` templates) were changed to `.webp` before building. No game logic was
changed and no new art was added.

To rebuild the game locally: unzip the latest starter, copy `assets/` into
`public/assets`, run `npm install` and `npm run build`, then copy the resulting
`dist/` over `sites/echoes/game/`. If you start again from the PNG assets,
convert them to WebP and update `src/constants.ts` as above. The game loads
Fraunces and Nunito from Google Fonts for its intended look; everything else
is local.

## Verify checklist

- `npm run check` (the full family build and verification chain)
- `node sites/echoes/build.js` alone produces `dist/` with six shared-layout
  pages plus `play/index.html`
- `/`, `/details/`, `/updates/`, `/notes/`, `/stages/`, `/feedback/`
- `/play/` loads, ENTER VILLAGE opens the village, and the feedback corner
  button works both inside the game and on the content pages
- Ko-fi link in header, footer, hub and `/feedback/`; opt-out toggle on
  `/feedback/`; the flagship shelf at `world.cybeia.com/games/` links here
- The free aggregate endpoint's `/feedback-summary` shows real plays, time and
  ratings for the id `echoes` once visitors play; dashes until then

Local preview: `npx serve sites/echoes/dist -l 4322`. A Cloudflare Web
Analytics beacon will report a CORS error on `localhost` - that is expected
for the beacon, not a site error.
