"use strict";

// Each site builds independently: node sites/echoes/build.js
//
// The pages are generated from data/stages.json, the record of the twelve
// attached ZIP stages. Nothing about the stage history is duplicated in HTML.
// The playable build is a committed, dependency-free Vite output in game/;
// it is copied into dist/play/ (a complete document of its own, hence the
// verifySkip entry in site.json) and gets the same feedback controls as the
// rest of the site.

const fs = require("node:fs");
const path = require("node:path");
const { buildSite, escapeHtml } = require("../../shared/build.js");

const SITE_DIR = __dirname;
const SHARED_DIR = path.join(SITE_DIR, "..", "..", "shared");
const DATA = path.join(SITE_DIR, "data", "stages.json");
const GAMES_HUB = path.join(SITE_DIR, "..", "games", "src", "feedback-hub");

const esc = escapeHtml;

function basePrefix(relative) {
  const dir = path.posix.dirname(relative);
  return dir === "." || dir === "" ? "./" : "../".repeat(dir.split("/").filter(Boolean).length);
}

function ul(items, className = "") {
  return `<ul${className ? ` class="${className}"` : ""}>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
}

function validate(data) {
  const errors = [];
  const ids = new Set();
  for (const stage of data.stages ?? []) {
    if (ids.has(stage.id)) errors.push(`duplicate stage id "${stage.id}"`);
    ids.add(stage.id);
    for (const field of ["zip", "captured", "label", "summary"]) {
      if (!stage[field]) errors.push(`stage "${stage.id}" is missing ${field}`);
    }
    if (!Number.isFinite(stage.bytes) || !Number.isFinite(stage.entries)) {
      errors.push(`stage "${stage.id}" needs numeric bytes and entries`);
    }
    if (!Array.isArray(stage.highlights) || !stage.highlights.length) {
      errors.push(`stage "${stage.id}" has no highlights`);
    }
    if (!Array.isArray(stage.notes) || !stage.notes.length) {
      errors.push(`stage "${stage.id}" has no notes`);
    }
  }
  const versions = [];
  for (const release of data.releases ?? []) {
    if (!ids.has(release.stage)) errors.push(`release ${release.version} points at unknown stage "${release.stage}"`);
    if (!Array.isArray(release.notes) || !release.notes.length) errors.push(`release ${release.version} has no notes`);
    versions.push(release.version);
  }
  for (const entry of data.journal ?? []) {
    if (entry.stage && !ids.has(entry.stage)) errors.push(`journal "${entry.topic}" points at unknown stage "${entry.stage}"`);
  }
  if (!ids.has(data.game?.sourceStage)) errors.push("game.sourceStage is not a stage id");
  const sorted = versions.slice().sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  if (versions.join() !== sorted.join()) errors.push("releases must be newest first");
  if (errors.length) throw new Error(`${DATA}:\n  ${errors.join("\n  ")}`);
  return { ids, stages: data.stages };
}

function stageLink(data, id) {
  const stage = data.stages.find((entry) => entry.id === id);
  return stage ? `<a href="../stages/index.html#stage-${esc(id)}">${esc(stage.label)} (${esc(stage.zip)})</a>` : esc(id);
}

function renderUpdates(data) {
  const releases = data.releases
    .map(
      (release, index) => `<details class="release"${index === 0 ? " open" : ""}>
  <summary><span class="release-version">v${esc(release.version)}</span><span class="release-name">${esc(release.name)}</span><span class="release-count">${release.notes.length} note${release.notes.length === 1 ? "" : "s"}</span></summary>
  ${ul(release.notes)}
  <p class="stage-link">Shipped in ${stageLink(data, release.stage)}.</p>
</details>`
    )
    .join("\n");
  return readTemplate("updates/index.html").replace("{{RELEASES}}", releases);
}

function size(bytes) {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e3).toFixed(0)} KB`;
}

function renderStages(data) {
  const cards = data.stages
    .map((stage, index) => {
      const files = stage.changed ?? stage.files ?? [];
      const version = stage.version ? `v${esc(stage.version)} · ${esc(stage.versionName)}` : esc(stage.versionName);
      return `<article class="stage-card" id="stage-${esc(stage.id)}">
  <header class="stage-head">
    <span class="stage-index">${String(index + 1).padStart(2, "0")}</span>
    <div><p class="eyebrow">${version}</p><h2>${esc(stage.label)}</h2></div>
  </header>
  <dl class="stage-facts">
    <div><dt>Archive</dt><dd>${esc(stage.zip)}</dd></div>
    <div><dt>Captured</dt><dd>${esc(stage.captured)}</dd></div>
    <div><dt>Size</dt><dd>${size(stage.bytes)} · ${stage.entries} entries</dd></div>
  </dl>
  <p class="stage-summary">${esc(stage.summary)}</p>
  <h3>What changed</h3>
  ${ul(stage.highlights)}
  <h3>${stage.changed ? "Files touched" : "Key files"}</h3>
  ${ul(files, "file-list")}
  <details class="stage-notes"><summary>Notes kept with this stage</summary>${ul(stage.notes)}</details>
</article>`;
    })
    .join("\n");
  return readTemplate("stages/index.html").replace("{{STAGE_CARDS}}", cards);
}

function renderNotes(data) {
  const devNotes = data.stages
    .filter((stage) => stage.notes?.length)
    .map(
      (stage) => `<details class="note-block">
  <summary><b>${esc(stage.label)}</b><span>${stage.version ? `v${esc(stage.version)}` : esc(stage.versionName)} · ${esc(stage.zip)}</span></summary>
  ${ul(stage.notes)}
</details>`
    )
    .join("\n");
  const journal = data.journal
    .map(
      (entry) => `<li class="journal-entry"><h3>${esc(entry.topic)}</h3><p>${esc(entry.text)}</p><p class="hb-fine">Stage: ${stageLink(data, entry.stage)}</p></li>`
    )
    .join("\n");
  const open = data.openItems
    .map((item) => `<li><span class="tag">${esc(item.kind)}</span> ${esc(item.text)}</li>`)
    .join("\n");
  return readTemplate("notes/index.html")
    .replace("{{DEV_NOTES}}", devNotes)
    .replace("{{JOURNAL}}", journal)
    .replace("{{OPEN_ITEMS}}", open);
}

function readTemplate(relative) {
  const file = path.join(SITE_DIR, "src", relative);
  const template = fs.readFileSync(file, "utf8");
  return template;
}

const data = JSON.parse(fs.readFileSync(DATA, "utf8"));
validate(data);
const sites = JSON.parse(fs.readFileSync(path.join(SHARED_DIR, "sites.json"), "utf8"));
const endpoint = sites.analytics?.gamesFeedbackEndpoint ?? "";
const hubConfig = {
  gameId: "echoes",
  gameTitle: data.game.title,
  version: data.game.version,
  apiBase: endpoint,
  kofiUrl: sites.social?.kofi ?? "https://ko-fi.com/Cybeia",
  shareUrl: sites.echoes,
  allowExternalSupport: true
};

const result = buildSite(SITE_DIR, {
  pages: {
    "updates/index.html": renderUpdates(data),
    "stages/index.html": renderStages(data),
    "notes/index.html": renderNotes(data)
  }
});

// Shared feedback controls: the same hub the games catalog uses, with this
// game's id, version and Ko-fi URL. Copy once, wire on every page.
const hubDir = path.join(result.dist, "feedback-hub");
fs.mkdirSync(hubDir, { recursive: true });
for (const name of ["feedback-hub.css", "feedback-hub.js"]) {
  fs.copyFileSync(path.join(GAMES_HUB, name), path.join(hubDir, name));
}

function injectHub(html, base, config) {
  const tags = [
    `<link rel="stylesheet" href="${base}feedback-hub/feedback-hub.css">`,
    `<script defer src="${base}feedback-hub/feedback-hub.js"></script>`,
    `<script>window.addEventListener('load',function(){if(window.initFeedbackHub)window.initFeedbackHub(${JSON.stringify(config)});});</script>`
  ].join("\n");
  return html.replace("</body>", `${tags}\n</body>`);
}

for (const relative of result.pages) {
  const file = path.join(result.dist, relative);
  const html = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, injectHub(html, basePrefix(relative), hubConfig));
}

// The playable static build (React/Vite output, committed with no runtime
// dependencies). Same feedback hub plus local play stats and funnel events.
const playDir = path.join(result.dist, "play");
fs.cpSync(path.join(SITE_DIR, "game"), playDir, { recursive: true });
const playFile = path.join(playDir, "index.html");
let play = fs.readFileSync(playFile, "utf8");
play = play.replace(
  "</head>",
  `<link rel="stylesheet" href="../feedback-hub/feedback-hub.css">\n</head>`
);
play = play.replace(
  "</body>",
  [
    `<script>window.ECHOES_ENDPOINT=${JSON.stringify(endpoint)};</script>`,
    `<script defer src="../echoes-metrics.js"></script>`,
    `<script defer src="../feedback-hub/feedback-hub.js"></script>`,
    `<script>window.addEventListener('load',function(){if(window.initFeedbackHub)window.initFeedbackHub(${JSON.stringify(hubConfig)});});</script>`,
    "</body>"
  ].join("\n")
);
fs.writeFileSync(playFile, play);

console.log(
  `built ${result.site} -> ${result.dist} (${result.pages.length} pages, ${data.stages.length} stages, ${data.releases.length} releases, playable v${data.game.version})`
);
