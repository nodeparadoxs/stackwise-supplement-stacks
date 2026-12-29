#!/usr/bin/env node
// Static site generator: node src/generate.js  ->  ./site
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const C = require("./config.js");
const REFS = require("./refs.js");
const ING = { ...require("./ingredients1.js"), ...require("./ingredients2.js"), ...require("./ingredients3.js") };
const STACKS = require("./stacks.js");
const FURTHER = require("./further-reading.js");
const ICONS = require("./icons.js");
const PRODUCTS = require("./products.js");
const TIMELINES = require("./timelines.js");
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, "..", "site"));

const TAG = (process.env.AFFILIATE_TAG || C.AFFILIATE_TAG || "").trim();
const HAS_TAG = !!TAG && TAG !== "AFFILIATE_TAG";
// LIVE = Amazon Creators API credentials + tag are set: the page hydrates live prices/images from /api/prices (see api/prices.js).
// Otherwise the site shows relative cost only ($-$$$$) and never prints a fixed dollar amount.
const LIVE = !!(process.env.CREATORS_CLIENT_ID && process.env.CREATORS_CLIENT_SECRET && HAS_TAG);
const TIERS = [{ k:"core", label:"Essentials", hint:"Essentials: the 2 core picks to start with." },
               { k:"std", label:"Complete", hint:"Complete: the full stack." },
               { k:"prem", label:"Advanced", hint:"Advanced: full stack plus optional extras with more caveats." }];
const TIER_LABEL = { core:"Essentials", std:"Complete", prem:"Advanced" };
const EVL = { strong:"Strong", moderate:"Moderate", emerging:"Emerging" };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const fmtDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { year:"numeric", month:"long", day:"numeric", timeZone:"UTC" });
const abs = p => C.BASE_URL.replace(/\/$/, "") + p;

// ---------- data checks (fail the build on safety-rule violations) ----------
for (const s of STACKS) {
  for (const t of ["core","std","prem"]) {
    const inc = { core:["core"], std:["core","std"], prem:["core","std","prem"] }[t];
    const vis = s.items.filter(x => inc.includes(x.tier)).map(x => x.ing);
    if (vis.includes("same") && vis.includes("st-johns-wort")) throw new Error(`${s.id}/${t}: SAMe and St. John's wort in the same tier`);
  }
  for (const x of s.items) { if (!ING[x.ing]) throw new Error("unknown ingredient " + x.ing); for (const c of x.cites) if (!REFS[c]) throw new Error("unknown ref " + c); }
}
for (const st of STACKS) if (!FURTHER[st.id]) throw new Error("missing further reading for " + st.id);
for (const [k, v] of Object.entries(PRODUCTS.ITEMS)) {
  if (!ING[k]) throw new Error("products for unknown ingredient " + k);
  if (ING[k].buy !== "amazon") throw new Error("products listed for non-amazon ingredient " + k);
  for (const p of Object.values(v)) if (!/^B0[A-Z0-9]{8}$/.test(p.asin) || !(p.price > 0)) throw new Error("bad product " + k + " " + p.asin);
}
for (const k of Object.keys(ING)) if (!TIMELINES[k]) throw new Error("missing timeline for " + k);
for (const [k, v] of Object.entries(ING)) for (const r of v.refs) if (!REFS[r]) throw new Error(`unknown ref ${r} in ${k}`);

// ---------- assets ----------
fs.rmSync(OUT, { recursive: true, force: true });
const write = (p, c) => { const f = path.join(OUT, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); };
const css = fs.readFileSync(path.join(__dirname, "assets", "styles.css"), "utf8");
const buildJs = fs.readFileSync(path.join(__dirname, "assets", "build.js"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "assets", "app.js"), "utf8") + "\n" + buildJs;
const hash = s => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);
const CSS_URL = `/assets/styles.${hash(css)}.css`, JS_URL = `/assets/app.${hash(js)}.js`;
write(CSS_URL, css); write(JS_URL, js);
const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#1f7a5a"/><rect x="7" y="19" width="18" height="5" rx="2.5" fill="#fff"/><rect x="9" y="12.5" width="14" height="5" rx="2.5" fill="#bfe6d4"/><rect x="11" y="6" width="10" height="5" rx="2.5" fill="#fff"/></svg>`;
write("/favicon.svg", FAVICON);
write("/_headers", "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://m.media-amazon.com https://images-na.ssl-images-amazon.com; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n"); // Cloudflare static-asset headers (ignored elsewhere)

// ---------- helpers ----------
const amazonUrl = q => `${C.AMAZON_DOMAIN}/s?k=${encodeURIComponent(q).replace(/%20/g, "+")}${HAS_TAG ? `&tag=${encodeURIComponent(TAG)}` : ""}`;
const tile = (slug, size = "") => { const g = ING[slug]; return `<span class="tile k-${g.kind} ${size}" aria-hidden="true"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[g.kind] || ICONS.compound}</g></svg></span>`; };
const dpUrl = asin => `${C.AMAZON_DOMAIN}/dp/${asin}/${HAS_TAG ? `?tag=${encodeURIComponent(TAG)}` : ""}`;

const KIND = { prime:{ label:"Prime", hint:"Premium pick: top brand, third-party tested where available" }, frugal:{ label:"Frugal Prime", hint:"Budget pick: proper form and dose from a reputable brand" } };
const picksOf = slug => (ING[slug].buy === "amazon" && PRODUCTS.ITEMS[slug]) || null;
const sized = u => u.replace(/^https:\/\/images-na\.ssl-images-amazon\.com\//, "https://m.media-amazon.com/").replace(/(\._[A-Z0-9_,]+_)?\.(jpg|jpeg|png)$/i, "._SL160_.$2");
const thumb = (slug, p, cls = "") => p && p.image
  ? `<img class="thumb ${cls}" src="${esc(sized(p.image))}" alt="" width="72" height="72" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : `<span class="thumb ph ${cls}" aria-hidden="true">${tile(slug, "sm")}</span>`;
const bars = n => `<span class="scale" role="img" aria-label="Relative cost ${n} of 4">${"$".repeat(n)}<span class="dim">${"$".repeat(4 - n)}</span></span>`;
const pscale = p => { const m = p.asNeeded ? p.price : p.monthly; return m < 8 ? 1 : m < 15 ? 2 : m < 30 ? 3 : 4; };
function pickCard(slug, kind, p) {
  const k = KIND[kind];
  return `<div class="pick pick-${kind}" data-asin="${p.asin}" data-units="${p.units || ""}" data-perday="${p.perDay || ""}" data-asneeded="${p.asNeeded ? 1 : 0}">${thumb(slug, p)}<div class="pick-main"><span class="pick-label" title="${esc(k.hint)}">${k.label}</span>
    <span class="pick-brand">${esc(p.brand)}</span><span class="pick-title">${esc(p.title)}</span>
    <span class="pick-price"><span class="rel">${bars(pscale(p))} <span class="muted">relative cost${p.asNeeded ? " per pack" : " per month"}</span></span><span class="live-price" hidden></span></span>
    <a class="buy sm" href="${esc(dpUrl(p.asin))}" target="_blank" rel="sponsored nofollow noopener">View on Amazon<span class="vh"> (${esc(k.label)}: ${esc(p.brand)}, opens in new tab)</span></a>${HAS_TAG ? `<span class="paid">(paid link)</span>` : ""}</div></div>`;
}
// "Buy all on Amazon": Amazon's multi-item cart form. Only verified ASINs of buyable ingredients; ask-first and search-only items are skipped.
const cartUrl = asins => `${C.AMAZON_DOMAIN}/gp/aws/cart/add.html?${asins.map((a, i) => `ASIN.${i + 1}=${encodeURIComponent(a)}&Quantity.${i + 1}=1`).join("&")}${HAS_TAG ? `&AssociateTag=${encodeURIComponent(TAG)}` : ""}`;
function buyAllSet(vis, kind) {
  const asins = [], skipped = [], held = [];
  const ids = vis.map(x => x.ing);
  // Same rule as Build a Stack: purchase links for Huperzine A combined with Alpha-GPC or citicoline are withheld.
  const heldCombo = ids.includes("huperzine-a") && (ids.includes("alpha-gpc") || ids.includes("citicoline"));
  for (const x of vis) {
    if (heldCombo && (x.ing === "huperzine-a" || x.ing === "alpha-gpc" || x.ing === "citicoline")) { held.push(x.ing); continue; }
    const P = picksOf(x.ing);
    const p = P && (kind === "prime" ? (P.prime || P.frugal) : (P.frugal || P.prime));
    if (p && p.asin) { if (!asins.includes(p.asin)) asins.push(p.asin); } else skipped.push(x.ing);
  }
  return { asins, skipped, held };
}
function buyAllBlock(s, k, inc) {
  const vis = s.items.filter(x => inc.includes(x.tier));
  const sets = { prime: buyAllSet(vis, "prime"), frugal: buyAllSet(vis, "frugal") };
  const paid = HAS_TAG ? ` <span class="paid">(paid link)</span>` : "";
  const btns = ["prime", "frugal"].filter(kind => sets[kind].asins.length).map(kind => {
    const n = sets[kind].asins.length, label = kind === "prime" ? "Prime" : "Frugal Prime";
    return `<a class="buy buyall buyall-${kind}" data-kind="${kind}" href="${esc(cartUrl(sets[kind].asins))}" target="_blank" rel="sponsored nofollow noopener">🛒 Buy all ${n} on Amazon<span class="vh"> (${label} picks, ${esc(TIER_LABEL[k])} tier, adds them to your Amazon cart, opens in new tab)</span></a>${paid}`;
  });
  const skipped = [...new Set([...sets.prime.skipped, ...sets.frugal.skipped])];
  const held = [...new Set([...sets.prime.held, ...sets.frugal.held])];
  const heldNote = held.length ? `<p class="small muted buyall-note">Leaves out ${esc(held.map(i => ING[i].name.replace(/ \(.*\)$/, "")).join(" and "))}: purchase links for these are withheld while they are combined, because together they can cause additive cholinergic effects.</p>` : "";
  const names = skipped.map(i => ING[i].name.replace(/ \(.*\)$/, ""));
  let note = "";
  if (skipped.length) {
    const ask = skipped.some(i => ING[i].buy !== "amazon"), nover = skipped.some(i => ING[i].buy === "amazon");
    const why = [nover ? "without a verified product link" : "", ask ? "marked ask-your-doctor or ask-your-pharmacist" : ""].filter(Boolean).join(" or ");
    note = btns.length
      ? `<p class="small muted buyall-note">Skips ${skipped.length} item${skipped.length > 1 ? "s" : ""} ${why}: ${esc(names.join(", "))}.</p>`
      : `<p class="small muted buyall-note">No Buy all link for this tier: none of its items has a verified Amazon product link.</p>`;
  }
  if (!btns.length && !note && !heldNote) return "";
  if (!btns.length && !note && heldNote) note = `<p class="small muted buyall-note">No Buy all link for this tier: none of its items has a verified Amazon product link that can be included.</p>`;
  return `<div class="buyall-box">${btns.length ? `<div class="buyall-grid">${["prime", "frugal"].map(kind => { const b = btns.find(x => x.includes(`data-kind="${kind}"`)); return `<div class="buyall-cell">${b ? `<span class="pick-label"${kind === "frugal" ? ' style="background:#9a6412"' : ""}>${kind === "prime" ? "Prime" : "Frugal Prime"}</span>${b}` : ""}</div>`; }).join("")}</div>` : ""}${btns.length ? `<p class="small muted buyall-how">Adds the verified ${esc(TIER_LABEL[k])}-tier picks to your Amazon cart. Review quantities and prices there before checking out.</p>` : ""}${note}${heldNote}</div>`;
}

const DISCLAIMER = "Product prices and availability are accurate as of the date/time indicated and are subject to change. Any price and availability information displayed on Amazon at the time of purchase will apply to the purchase of this product.";
const priceNote = `<p class="price-note" data-static="1">Cost is shown as relative levels ($ to $$$$), not prices. Check the current price and label on Amazon before you buy.</p>`;
function buyCta(slug, { note = true } = {}) {
  const g = ING[slug];
  if (g.buy === "test-first") return `<span class="ask" title="We don't link this product">🩺 Ask your doctor / get tested first</span>`;
  if (g.buy === "pharmacist-first") return `<span class="ask" title="We don't link this product">💊 Ask your pharmacist first</span>`;
  const P = picksOf(slug);
  if (P) {
    const one = !(P.prime && P.frugal);
    return `<div class="picks${one ? " one" : ""}">${["prime","frugal"].filter(k => P[k]).map(k => pickCard(slug, k, P[k])).join("")}</div>
      ${one ? `<p class="price-note note-one">Only one product passed our checks so far. <a href="${esc(amazonUrl(g.q))}" target="_blank" rel="sponsored nofollow noopener">Compare other brands on Amazon</a>.</p>` : ""}${note ? priceNote : ""}`;
  }
  return `<span class="buywrap"><a class="buy" href="${esc(amazonUrl(g.q))}" target="_blank" rel="sponsored nofollow noopener">Search Amazon<span class="vh"> (opens in new tab)</span></a>${HAS_TAG ? `<span class="paid">(paid link)</span>` : ""}<span class="paid">No verified pick yet</span></span>`;
}
// approximate monthly cost of a list of stack items: { prime, frugal, priced, unpriced, asNeeded }
function stackCost(items) {
  const r = { prime:0, frugal:0, priced:0, unpriced:0, asNeeded:0, single:0 };
  for (const x of items) {
    const P = picksOf(x.ing); if (!P) { if (ING[x.ing].buy === "amazon") r.unpriced++; continue; }
    const pr = P.prime || P.frugal, fr = P.frugal || P.prime;
    const m = p => p.asNeeded ? p.price : p.monthly;
    r.prime += m(pr); r.frugal += m(fr); r.priced++; if (!(P.prime && P.frugal)) r.single++; if (pr.asNeeded || fr.asNeeded) r.asNeeded++;
  }
  return r;
}
const TIER_INC = { core:["core"], std:["core","std"], prem:["core","std","prem"] };
const scale = n => n < 30 ? "$" : n < 70 ? "$$" : n < 130 ? "$$$" : "$$$$";
const refLink = id => { const r = REFS[id]; return `<a href="${esc(r.u)}" target="_blank" rel="noopener">${esc(r.t)}${r.y ? ` (${r.y})` : ""}</a>`; };
const list = (arr, cls = "") => arr && arr.length ? `<ul class="${cls}">${arr.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">None well documented.</p>`;
const goalsFor = slug => STACKS.flatMap(s => s.items.filter(x => x.ing === slug).map(x => ({ s, x })));
const evRange = slug => { const evs = [...new Set(goalsFor(slug).map(o => o.x.ev))]; return ["strong","moderate","emerging"].filter(e => evs.includes(e)); };
const evPill = ev => `<span class="pill ev-${ev}">${EVL[ev]} evidence</span>`;

// Ingredient detail body (shared by modal + static page). h = heading level for sections.
function ingBody(slug, { inModal = false } = {}) {
  const g = ING[slug], goals = goalsFor(slug), H = inModal ? "h3" : "h2";
  return `
  ${g.aka ? `<p class="aka">Also known as: ${esc(g.aka)}</p>` : ""}
  <p class="lead">${esc(g.long)}</p>
  <div class="cta-row">${buyCta(slug)}</div>
  <section><${H}>How it works</${H}><p>${esc(g.how)}</p></section>
  <section><${H}>Typical dose</${H}><p>${esc(g.dose)}</p><p class="muted small">Doses are ranges used in research or on labels, not personal advice.</p></section>
  <section><${H}>Evidence, graded per goal</${H}>
    ${goals.length ? `<ul class="goals">${goals.map(({ s, x }) => `<li><a href="/stack/${s.id}/">${esc(s.name)}</a> ${evPill(x.ev)}<br><span class="small">${esc(x.claim)}</span></li>`).join("")}</ul>` : `<p>Not included in any stack. ${goalsSkipped(slug)}</p>`}
    <p class="small muted">The same ingredient can earn different grades for different goals. <a href="/methodology/#grading">How we grade</a>.</p></section>
  <section class="warnbox"><${H}>⚠️ Warnings</${H}>${list(g.warn)}</section>
  <section class="warnbox"><${H}>Interactions (drugs & supplements)</${H}>${list(g.inter)}</section>
  <section class="warnbox"><${H}>Who should avoid it</${H}>${list(g.avoid)}</section>
  ${TIMELINES[slug] ? `<section class="timeline-box"><${H}>When to expect effects</${H}><p><strong>${esc(TL_BUCKETS[TIMELINES[slug].b])}</strong> — ${esc(TIMELINES[slug].note)}</p><p class="small"><strong>When to take:</strong> ${esc(TIMELINES[slug].when)}.</p><p class="small muted">Based on when studies typically measured effects; individual results vary.</p></section>` : ""}
  <section><${H}>Sources</${H}><ol class="refs">${g.refs.map(r => `<li>${refLink(r)}</li>`).join("")}</ol></section>
  <p class="small muted">Last reviewed ${fmtDate(g.lastReviewed || C.LAST_REVIEWED)} · Not medical advice — check with your doctor or pharmacist, especially if you take medication.</p>`;
}
function goalsSkipped(slug) { const s = STACKS.find(s => (s.skipped || []).some(k => k.ing === slug)); return s ? esc(s.skipped.find(k => k.ing === slug).why) : ""; }
const tpl = slug => `<template id="tpl-${slug}"><div class="m-head">${tile(slug, "lg")}<div><h2 id="m-title">${esc(ING[slug].name)}</h2><p class="small muted">${esc(ING[slug].short)}</p></div></div>${ingBody(slug, { inModal: true })}<p class="fullpage"><a href="/ingredient/${slug}/">Open the full ${esc(ING[slug].name)} page →</a></p></template>`;

// ---------- layout ----------
const ASSOC = "As an Amazon Associate I earn from qualifying purchases.";
const disclosureBar = HAS_TAG ? `${ASSOC} ${esc(C.SITE_NAME)} may earn a commission at no extra cost to you. Not medical advice — <a href="/about/#affiliate">safety &amp; disclosures</a>.`
  : `Independent, evidence-graded guide. Not medical advice — <a href="/about/">safety &amp; disclosures</a>.`;
const affiliateFooter = HAS_TAG ? `<p><strong>Affiliate disclosure:</strong> ${ASSOC} ${esc(C.SITE_NAME)} may earn a commission when you buy through our Amazon links, at no extra cost to you. Links marked “(paid link)” are affiliate links. Where prices appear they come from Amazon and carry a date/time stamp. This never changes which ingredients or products are included or how they are graded.</p>`
  : `<p><strong>Links:</strong> Product buttons go to specific Amazon product pages we picked (a Prime and a Frugal Prime option where we could verify both). Costs are shown as relative levels ($ to $$$$), not prices.</p>`;
function page({ path: p, title, desc, body, jsonld = [], type = "website", noindex = false }) {
  const url = abs(p), full = p === "/" ? title : `${title} | ${C.SITE_NAME}`;
  const ld = [{ "@context":"https://schema.org", "@type":"WebSite", name:C.SITE_NAME, url:abs("/") }, ...jsonld];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(full)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
${noindex ? '<meta name="robots" content="noindex">' : ""}
<meta property="og:type" content="${type}"><meta property="og:site_name" content="${esc(C.SITE_NAME)}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(full)}"><meta name="twitter:description" content="${esc(desc)}">
${LIVE ? '<meta name="sw-live" content="1">' : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${CSS_URL}">
<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, "\\u003c")}</script>
</head><body data-tier="std">
<a class="skip" href="#main">Skip to content</a>
<header class="top"><a href="/" class="brand"><img src="/favicon.svg" alt="" width="26" height="26"><span>${esc(C.SITE_NAME)}</span></a>
<nav aria-label="Main"><a href="/">Stacks</a><a href="/build/" class="nav-build">Build a Stack</a><a href="/ingredients/">Ingredients A–Z</a><a href="/methodology/">Methodology</a><a href="/about/">Safety &amp; Disclosures</a></nav></header>
<div class="disclosure-bar">${disclosureBar}</div>
<main id="main">${body}</main>
<footer class="foot"><p><strong>Not medical advice.</strong> Educational content only; not intended to diagnose, treat, cure or prevent any disease. Supplements can interact with medications and health conditions — talk to your doctor or pharmacist before starting, especially if you are pregnant, breastfeeding, under 18, or take prescription drugs.</p>
${affiliateFooter}<p class="muted">© ${new Date().getFullYear()} ${esc(C.SITE_NAME)} · <a href="/methodology/">Methodology</a> · <a href="/about/">Safety &amp; Disclosures</a>${C.CONTACT_EMAIL ? ` · <a href="mailto:${esc(C.CONTACT_EMAIL)}">Contact / corrections</a>` : ""}</p></footer>
<div id="modal" class="modal" hidden><div class="m-backdrop" data-close></div><div class="m-panel" role="dialog" aria-modal="true" aria-labelledby="m-title" tabindex="-1"><button class="m-close" type="button" data-close aria-label="Close">×</button><div class="m-body"></div></div></div>
<script src="${JS_URL}" defer></script></body></html>`;
}
const tierToggle = () => `<div class="tierbox"><div class="tiers" role="group" aria-label="Stack size">${TIERS.map(t => `<button type="button" data-tier="${t.k}" aria-pressed="${t.k === "std"}">${t.label}</button>`).join("")}</div><div class="tier-hint" aria-live="polite">${TIERS[1].hint}</div></div>`;
const crumbs = items => ({ "@context":"https://schema.org", "@type":"BreadcrumbList", itemListElement: items.map(([n, p], i) => ({ "@type":"ListItem", position:i + 1, name:n, item:abs(p) })) });
const urls = [];
const TL_BUCKETS = ["Day 1 (within hours)", "1–2 weeks", "2–4 weeks", "4–8 weeks", "8–12+ weeks"];
const TL_SHORT = ["Day 1", "1–2 wk", "2–4 wk", "4–8 wk", "8–12+ wk"];
const emit = (p, html, lastmod = C.LAST_REVIEWED) => { write(p === "/" ? "/index.html" : p + "index.html", html); urls.push({ loc: abs(p), lastmod }); };

// ---------- home ----------
const groups = [...new Set(STACKS.map(s => s.group))];
const cardCost = s => `<div class="card-cost">${Object.entries(TIER_INC).map(([k, inc]) => { const c = stackCost(s.items.filter(x => inc.includes(x.tier))); const n = v => scale(v).length; return `<span class="tl tl-${k}">${c.priced ? `<span class="cc"><em>Frugal</em> ${bars(n(c.frugal))}</span> <span class="cc"><em>Prime</em> ${bars(n(c.prime))}</span>` : "Ask-first items only"}</span>`; }).join("")}</div>`;
const proven = s => s.items.some(x => x.tier === "core" && x.ev === "strong");
const PROVEN = STACKS.filter(proven).sort((a, b) => b.items.filter(x => x.ev === "strong").length - a.items.filter(x => x.ev === "strong").length);
function provenSection() {
  const cards = PROVEN.map(s => {
    const strong = s.items.filter(x => x.ev === "strong");
    return `<a class="card proven-card" href="/stack/${s.id}/"><div class="tiles">${s.items.slice(0, 4).map(x => tile(x.ing, "sm")).join("")}</div><h3>${esc(s.name)}</h3><p>${esc(s.tagline)}</p>
      <p class="small proven-why"><strong>Strong evidence for:</strong> ${strong.map(x => esc(ING[x.ing].name.replace(/ \(.*\)$/, "")) + (x.tier === "core" ? "" : " <span class=\"muted\">(" + TIER_LABEL[x.tier] + " tier)</span>")).join(", ")}</p>${cardCost(s)}</a>`;
  }).join("");
  return `<section class="proven" id="most-proven"><div class="proven-head"><h2>★ Most Proven Stacks</h2><p>These ${PROVEN.length} stacks include at least one <strong>Essentials</strong> (core) ingredient graded <strong>Strong</strong> for that goal — consistent benefit across multiple randomized trials, meta-analyses or NIH reviews, or correcting a well-established deficiency. “Strong” describes the research, not a guarantee for you. Other stacks can still be useful; their evidence is just thinner. <a href="/methodology/#grading">How we grade</a>.</p></div><div class="grid">${cards}</div></section>`;
}
const card = s => {
  const nm = x => esc(ING[x.ing].name.replace(/ \(.*\)$/, ""));
  const names = [["core",["core"]],["std",["core","std"]],["prem",["core","std","prem"]]].map(([k, inc]) => `<span class="tl tl-${k}">${s.items.filter(x => inc.includes(x.tier)).map(nm).join(" · ")}</span>`).join("");
  const search = [s.name, s.tagline, s.group, ...s.items.map(x => ING[x.ing].name + " " + (ING[x.ing].aka || ""))].join(" ").toLowerCase();
  return `<a class="card" href="/stack/${s.id}/" data-group="${esc(s.group)}"${proven(s) ? ' data-proven="1"' : ""} data-search="${esc(search)}"><div class="tiles">${s.items.slice(0, 4).map(x => tile(x.ing, "sm")).join("")}</div><h3>${esc(s.name)}</h3><p>${esc(s.tagline)}</p><div class="ings">${names}</div>${cardCost(s)}</a>`;
};
emit("/", page({ path:"/", title:`${C.SITE_NAME} — Evidence-graded supplement stacks for every goal`,
  desc:`Simple supplement stacks for ${STACKS.length} goals — sleep, focus, energy, stress, muscle and more — with plain-English explanations, cited evidence grades and safety notes.`,
  body:`<section class="hero"><h1>Supplement stacks for every goal, with the evidence and warnings up front.</h1>
  <p>${STACKS.length} goals · ${Object.keys(ING).length} ingredients · every claim cited. Pick a goal, choose how far you want to go, and tap any ingredient for doses, interactions and who should avoid it.</p>
  <p class="hero-cta"><a class="btn-primary" href="/build/">🧩 Build a Stack</a> <a class="btn-ghost" href="#most-proven">See the most proven stacks ↓</a></p></section>
  ${provenSection()}
  <div class="controls"><label class="vh" for="q">Search goals or ingredients</label><input class="search" id="q" type="search" placeholder="Search goals or ingredients (e.g. sleep, magnesium)…" autocomplete="off">
  <div class="chips" role="group" aria-label="Filter by category"><button type="button" class="chip" data-g="All" aria-pressed="true">All</button><button type="button" class="chip chip-proven" data-g="Most proven" aria-pressed="false">★ Most proven</button>${groups.map(g => `<button type="button" class="chip" data-g="${esc(g)}" aria-pressed="false">${esc(g)}</button>`).join("")}</div>${tierToggle()}</div>
  ${groups.map(g => `<section class="grp" data-grp="${esc(g)}"><h2 class="group-title">${esc(g)}</h2><div class="grid">${STACKS.filter(s => s.group === g).map(card).join("")}</div></section>`).join("")}
  <p class="empty" hidden>No stacks match your search.</p>`,
  jsonld:[{ "@context":"https://schema.org", "@type":"ItemList", name:"Supplement stacks by goal", itemListElement: STACKS.map((s, i) => ({ "@type":"ListItem", position:i + 1, url:abs(`/stack/${s.id}/`), name:s.name })) }] }));

// ---------- stack pages ----------
function costBox(s) {
  const rows = Object.entries(TIER_INC).map(([k, inc]) => {
    const vis = s.items.filter(x => inc.includes(x.tier));
    const c = stackCost(vis);
    if (!c.priced) return `<div class="tl tl-${k}"><p class="small muted">No products to compare in this tier yet.</p>${buyAllBlock(s, k, inc)}</div>`;
    const pairs = vis.map(x => picksOf(x.ing)).filter(Boolean).map(P => { const a = (P.prime || P.frugal).asin, b = (P.frugal || P.prime).asin; return [a, b]; });
    const pn = scale(c.prime).length, fn = scale(c.frugal).length;
    const verdict = fn < pn ? "Frugal Prime is the lower-cost route for this tier." : "Both options land in the same budget band for this tier.";
    const notes = [c.unpriced ? `${c.unpriced} item(s) without a verified product aren't counted` : "", c.asNeeded ? `${c.asNeeded} as-needed item(s) counted at one pack` : "", c.single ? `${c.single} item(s) have only one verified product, used in both options` : ""].filter(Boolean).join("; ");
    return `<div class="tl tl-${k}" data-pairs="${esc(JSON.stringify(pairs))}"><div class="costs"><div class="cost cost-prime"><span class="pick-label">Prime</span>${bars(pn)}<span class="small muted">Premium brands</span></div>
      <div class="cost cost-frugal"><span class="pick-label">Frugal Prime</span>${bars(fn)}<span class="small muted">Budget-friendly picks</span></div></div>
      <p class="small"><strong>${verdict}</strong></p><div class="live-cost small" hidden></div>
      <p class="small muted">${TIER_LABEL[k]} tier, ${c.priced} product(s) at typical doses.${notes ? " " + esc(notes.charAt(0).toUpperCase() + notes.slice(1)) + "." : ""}</p>${buyAllBlock(s, k, inc)}</div>`;
  }).join("");
  return `<section class="box budget" aria-labelledby="cost-${s.id}"><h2 id="cost-${s.id}">💸 Budget: Prime vs Frugal Prime</h2>
    <p class="small">Both options work. <strong>Prime</strong> picks a premium brand that's third-party tested where possible; <strong>Frugal Prime</strong> picks a cheaper product with the right form and dose from a reputable brand. More $ = higher monthly cost.</p>${rows}${priceNote}</section>`;
}
for (const s of STACKS) {
  const p = `/stack/${s.id}/`, lr = s.lastReviewed || C.LAST_REVIEWED;
  const citeIds = []; const cn = id => { let i = citeIds.indexOf(id); if (i < 0) { citeIds.push(id); i = citeIds.length - 1; } return i + 1; };
  const items = s.items.map(x => {
    const g = ING[x.ing];
    const cites = x.cites.map(c => `<a class="cite" href="#ref-${cn(c)}" aria-label="Source ${cn(c)}">[${cn(c)}]</a>`).join("");
    return `<li class="item t-${x.tier}" data-ing-row="${x.ing}">
      <a class="ing-link" href="/ingredient/${x.ing}/" data-ing="${x.ing}">${tile(x.ing)}<span class="vh">More about </span></a>
      <div class="item-main"><h3><a href="/ingredient/${x.ing}/" data-ing="${x.ing}">${esc(g.name)}</a> <span class="pill tier-${x.tier}">${TIER_LABEL[x.tier]}</span></h3>
        <p class="what">${esc(x.claim)} ${cites}</p>
        <div class="meta">${evPill(x.ev)}<span class="pill">Dose: ${esc(x.dose || g.dose)}</span><button type="button" class="more" data-ing="${x.ing}">Details, warnings &amp; interactions</button></div></div>
      <div class="item-cta${picksOf(x.ing) ? " wide" : ""}">${buyCta(x.ing, { note:false })}</div></li>`;
  }).join("");
  const safety = s.safety.map(z => `<li${z.for ? ` data-for="${z.for.join(" ")}"` : ""}>${esc(z.text)} ${z.cites.map(c => `<a class="cite" href="#ref-${cn(c)}">[${cn(c)}]</a>`).join("")}</li>`).join("");
  const skipped = (s.skipped || []).map(k => `<li><a href="/ingredient/${k.ing}/" data-ing="${k.ing}">${tile(k.ing, "sm")} ${esc(ING[k.ing].name)}</a> — ${esc(k.why)}</li>`).join("");
  const ingSet = [...new Set([...s.items.map(x => x.ing), ...(s.skipped || []).map(k => k.ing)])];
  const desc = `${s.name} supplement stack: ${s.items.map(x => ING[x.ing].name.replace(/ \(.*\)$/, "")).join(", ")}. Doses, evidence grades, interactions and safety notes, with sources.`;
  emit(p, page({ path:p, type:"article", title:`${s.name} Supplement Stack`, desc,
    body:`<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Stacks</a> › <span>${esc(s.group)}</span></nav>
    <div class="stack-head"><div><h1>${esc(s.name)} Stack</h1><p class="sub">${esc(s.tagline)}</p><p class="small muted">Last reviewed ${fmtDate(lr)} · <a href="/methodology/">How we grade evidence</a></p></div>${tierToggle()}</div>
    <p class="note"><strong>Graded for this goal:</strong> each evidence badge rates the research <em>for ${esc(s.name.toLowerCase())}</em> specifically. The same ingredient can score differently elsewhere — e.g. creatine is <em>Strong</em> for muscle but only <em>Emerging</em> for brain health.</p>
    ${costBox(s)}
    <ol class="items">${items}</ol>
    <p class="tier-more small muted"></p>${priceNote}
    ${skipped ? `<section class="box"><h2>Considered but not included</h2><ul class="plain">${skipped}</ul></section>` : ""}
    <section class="box warn"><h2>⚠️ Safety notes for this stack</h2><ul>${safety}</ul><p class="small muted">Start low and add one product at a time. Check with your doctor or pharmacist, especially if you take medication or are pregnant or breastfeeding.</p></section>
    <section class="box further"><h2>📘 Further reading</h2><p><a href="${esc(FURTHER[s.id].u)}" target="_blank" rel="noopener">${esc(FURTHER[s.id].t)}</a><br><span class="small muted">${esc(FURTHER[s.id].by)} · free to read</span></p></section>
    <section class="box"><h2 id="sources">Sources</h2><ol class="refs">${citeIds.map((id, i) => `<li id="ref-${i + 1}">${refLink(id)}</li>`).join("")}</ol></section>
    ${ingSet.map(tpl).join("")}`,
    jsonld:[{ "@context":"https://schema.org", "@type":"MedicalWebPage", name:`${s.name} Supplement Stack`, description:desc, url:abs(p), lastReviewed:lr, inLanguage:"en",
      about:{ "@type":"Thing", name:s.name }, mentions: s.items.map(x => ({ "@type":"DietarySupplement", name:ING[x.ing].name, url:abs(`/ingredient/${x.ing}/`) })),
      citation: citeIds.map(id => REFS[id].u) }, crumbs([["Stacks","/"],[s.name,p]])] }), lr);
}

// ---------- ingredient pages ----------
for (const [slug, g] of Object.entries(ING)) {
  const p = `/ingredient/${slug}/`, lr = g.lastReviewed || C.LAST_REVIEWED;
  emit(p, page({ path:p, type:"article", title:`${g.name}: benefits, dose, interactions & who should avoid it`,
    desc:`${g.name}: ${g.short} Typical dose, how it works, evidence by goal, warnings, drug interactions and sources.`,
    body:`<nav class="crumbs" aria-label="Breadcrumb"><a href="/ingredients/">Ingredients A–Z</a> › <span>${esc(g.name)}</span></nav>
    <article class="ing-page"><div class="m-head">${tile(slug, "lg")}<div><h1>${esc(g.name)}</h1><p class="sub">${esc(g.short)}</p></div></div>${ingBody(slug)}</article>`,
    jsonld:[{ "@context":"https://schema.org", "@type":"MedicalWebPage", name:g.name, url:abs(p), lastReviewed:lr, inLanguage:"en",
      about:{ "@type":"DietarySupplement", name:g.name, alternateName:g.aka || undefined, description:g.long, mechanismOfAction:g.how, safetyConsideration:[...g.warn, ...g.avoid].join(" ") },
      citation:g.refs.map(r => REFS[r].u) }, crumbs([["Ingredients A–Z","/ingredients/"],[g.name,p]])] }), lr);
}

// ---------- A–Z ----------
const sorted = Object.keys(ING).sort((a, b) => ING[a].name.localeCompare(ING[b].name));
emit("/ingredients/", page({ path:"/ingredients/", title:"Supplement Ingredients A–Z", desc:`All ${sorted.length} ingredients in our stacks: what each does, typical dose, evidence by goal, warnings and interactions.`,
  body:`<section class="hero small-hero"><h1>Ingredients A–Z</h1><p>${sorted.length} distinct ingredients. Tap one for dose, evidence by goal, warnings, interactions and sources.</p>
  <label class="vh" for="q">Filter ingredients</label><input class="search" id="q" type="search" placeholder="Filter ingredients…" autocomplete="off"></section>
  <ul class="az">${sorted.map(slug => { const g = ING[slug]; return `<li class="card az-card" data-search="${esc((g.name + " " + (g.aka || "") + " " + g.short).toLowerCase())}"><a href="/ingredient/${slug}/" data-ing="${slug}">${(() => { const P = picksOf(slug); const p = P && ((P.prime && P.prime.image && P.prime) || (P.frugal && P.frugal.image && P.frugal)); return p ? thumb(slug, p, "az-thumb") : tile(slug); })()}<span><strong>${esc(g.name)}</strong><span class="small">${esc(g.short)}</span><span class="evs">${evRange(slug).map(e => `<span class="pill ev-${e}">${EVL[e]}</span>`).join("")}${g.buy !== "amazon" ? `<span class="pill tag-ask">Check first</span>` : ""}</span></span></a></li>`; }).join("")}</ul>
  <p class="empty" hidden>No ingredients match.</p>${sorted.map(tpl).join("")}`,
  jsonld:[{ "@context":"https://schema.org", "@type":"ItemList", name:"Supplement ingredients", itemListElement: sorted.map((s, i) => ({ "@type":"ListItem", position:i + 1, url:abs(`/ingredient/${s}/`), name:ING[s].name })) }] }));

// ---------- methodology ----------
const counts = { strong:0, moderate:0, emerging:0 }; STACKS.forEach(s => s.items.forEach(x => counts[x.ev]++));
emit("/methodology/", page({ path:"/methodology/", title:"Methodology: how we choose and grade supplements", desc:"How StackWise selects ingredients, grades evidence per goal (Strong / Moderate / Emerging), builds Essentials / Complete / Advanced tiers and handles safety.",
  body:`<article class="prose"><h1>Methodology</h1><p class="small muted">Last reviewed ${fmtDate(C.LAST_REVIEWED)}</p>
  <h2>What we're trying to do</h2><p>Give a plain-English starting point for common goals: which ingredients have actually been studied, how strong that research is, what dose was used, and what could go wrong. We're a summary of published research — not a substitute for a clinician who knows your health and medications.</p>
  <h2 id="grading">Evidence grades (assigned per goal)</h2>
  <p>Every ingredient in a stack gets a grade <strong>for that specific goal</strong>, because the research differs by outcome. Creatine, for example, is <em>Strong</em> for muscle and strength (hundreds of trials) but <em>Emerging</em> for brain health (fewer, smaller studies). The ingredient pages list every grade it has.</p>
  <table class="rubric"><thead><tr><th>Grade</th><th>What it means</th></tr></thead><tbody>
  <tr><td>${evPill("strong")}</td><td>Consistent benefit for this goal across multiple randomized controlled trials, summarized in meta-analyses, systematic reviews, position stands or NIH fact sheets — or the ingredient corrects a well-established deficiency that causes the problem.</td></tr>
  <tr><td>${evPill("moderate")}</td><td>Several randomized trials or a meta-analysis point the same way, but effects are smaller, the trials are short or small, quality is mixed, or the evidence comes from a specific population.</td></tr>
  <tr><td>${evPill("emerging")}</td><td>Only a few small trials, mixed or conflicting results, mostly animal/lab data, or benefit is plausible but not demonstrated for this goal. Treat these as optional experiments, not essentials.</td></tr></tbody></table>
  <p>Current mix across all stack slots: ${counts.strong} Strong, ${counts.moderate} Moderate, ${counts.emerging} Emerging.</p>
  <h2>Citations</h2><p>Every stack claim links to at least one source: an NIH Office of Dietary Supplements or NCCIH fact sheet, MedlinePlus, a professional position stand, or a PubMed-indexed trial or review. We describe what research has <em>studied</em>, not promises of results. Supplements are not approved by the FDA to diagnose, treat, cure or prevent disease.</p>
  <h2>Tiers: Essentials, Complete, Advanced</h2><ul><li><strong>Essentials</strong> — the two core picks for the goal, chosen for evidence and safety.</li><li><strong>Complete</strong> — the full stack.</li><li><strong>Advanced</strong> — optional extras that have thinner evidence or more caveats. Read the warnings first.</li></ul>
  <p>Tiers are about how far you want to go, not price.</p>
  <h2 id="products">How we pick products: Prime and Frugal Prime</h2><p>For each ingredient you can buy without a test or prescription check, we list up to two specific Amazon products that both work:</p>
  <ul><li><strong>Prime</strong>: a premium brand with a good form and research-backed dose, third-party tested (NSF, USP, Informed Sport or published lab testing) wherever such a product exists.</li>
  <li><strong>Frugal Prime</strong>: a cheaper product from a reputable brand that still gives the right form and dose, so you are not paying for a weaker product.</li></ul>
  <p>Every product link was checked on ${fmtDate(PRODUCTS.CHECKED)}: we confirmed the listing exists and has a current offer, using the Amazon product page or Amazon price-tracking data. Listings that were discontinued, out of stock for months, multi-packs, or that didn't match the ingredient were dropped. When no product passed, we link to an Amazon search instead. No brand pays to be picked.</p>
  <p>Cost is shown as relative levels, $ (lowest) to $$$$ (highest), based on the approximate monthly cost of each product at the typical dose on the ingredient page (price × 30 ÷ servings per bottle × daily servings; as-needed items per pack). Stack levels add up the items in the tier you choose; items marked “ask first” are never priced. We don't print fixed prices because they change daily.${LIVE ? ' When live Amazon data is available, current prices appear next to each product with the time they were retrieved and Amazon\'s disclaimer: “' + DISCLAIMER + '”' : ""}</p>
  <p>Products for tests-first or pharmacist-first ingredients (e.g. iron, SAMe, St. John's wort, AREDS2) are intentionally not linked.</p>
  <h2>Safety rules we apply</h2><ul>
  <li>Products that should only be taken after a test or diagnosis (iron, the AREDS2 eye formula) get no buy button, and neither do high-interaction products (St. John's wort, SAMe). Instead we tell you to check with your doctor or pharmacist first.</li>
  <li>Strongly serotonergic options (SAMe, St. John's wort) never appear together in a tier, and combination warnings are shown.</li>
  <li>Safety notes on a stack page update to match the tier you're viewing.</li>
  <li>Ingredients with serious regulatory or safety concerns (e.g., yohimbe, red yeast rice, bitter orange) are excluded and flagged.</li></ul>
  <h2>Review dates</h2><p>Each page shows a "last reviewed" date — the last time its claims, doses and sources were checked against the cited references.</p>
  <h2>What we don't do</h2><ul><li>We don't accept payment to include or rank ingredients.</li><li>We don't make personal dose recommendations.</li><li>We don't accept payment to pick a product. Prime and Frugal Prime picks follow the <a href="/methodology/#products">rules in our methodology</a>.</li></ul>
  ${C.CONTACT_EMAIL ? `<h2>Corrections</h2><p>Spotted an error? Email <a href="mailto:${esc(C.CONTACT_EMAIL)}">${esc(C.CONTACT_EMAIL)}</a>.</p>` : ""}</article>`,
  jsonld:[{ "@context":"https://schema.org", "@type":"WebPage", name:"Methodology", url:abs("/methodology/"), lastReviewed:C.LAST_REVIEWED }] }));

// ---------- about / safety & disclosures ----------
emit("/about/", page({ path:"/about/", title:"Safety & Disclosures", desc:"Important safety information, drug–supplement interactions and affiliate disclosure.",
  body:`<article class="prose"><h1>Safety &amp; Disclosures</h1>
  <section class="box warn"><h2>Important safety information</h2><ul>
  <li>This site is educational and is <strong>not medical advice</strong>. Supplements are not FDA-approved to diagnose, treat, cure or prevent disease, and quality varies — look for third-party testing (USP Verified, NSF Certified, Informed Sport). <a href="${REFS.fda_ds.u}" target="_blank" rel="noopener">FDA on dietary supplements</a>.</li>
  <li>Talk to a doctor or pharmacist before starting, especially if you are pregnant, breastfeeding, under 18, scheduled for surgery, or take prescription drugs.</li>
  <li><strong>St. John's wort</strong> interacts with antidepressants (serotonin syndrome), hormonal birth control (failure), blood thinners, HIV and transplant drugs and many more. Never combine it with SAMe.</li>
  <li><strong>Huperzine A</strong> is a cholinesterase inhibitor; don't combine it with Alzheimer's drugs or stack it with high-dose choline sources like Alpha-GPC. No cycling schedule has been validated.</li>
  <li><strong>Omega-3</strong> above ~1 g/day is linked to a higher risk of atrial fibrillation in large trials, and adds to bleeding risk with blood thinners.</li>
  <li><strong>Ashwagandha</strong> can affect thyroid hormones and has rare reports of liver injury; avoid in pregnancy and autoimmune disease.</li>
  <li><strong>Yohimbe/yohimbine</strong> is not recommended — linked to high blood pressure, heart-rhythm problems and anxiety. Sexual-enhancement and weight-loss products are often spiked with hidden drugs (<a href="${REFS.fda_sex.u}" target="_blank" rel="noopener">FDA</a>).</li>
  <li><strong>Blood thinners</strong>: fish oil, ginkgo, garlic, curcumin, vitamin K2 and others can change bleeding risk or warfarin's effect.</li>
  <li><strong>Iron</strong> should only be taken when a blood test shows you need it; accidental iron overdose is dangerous for children.</li>
  <li>Add one new supplement at a time so you can spot side effects. Count overlapping ingredients (caffeine, zinc, magnesium, vitamin D, B6) across stacks.</li></ul></section>
  <h2 id="affiliate">Affiliate disclosure</h2>${HAS_TAG ? `<p><strong>${ASSOC}</strong></p><p>In plain English: ${esc(C.SITE_NAME)} may earn a commission if you click an Amazon link on this site and buy something, at no extra cost to you. Links labeled “(paid link)” are affiliate links. Commissions never affect which ingredients or products we pick or how we grade them. Prices, when shown, are provided by Amazon and are accurate only as of the date/time shown.</p>` : `<p>Product buttons link to specific Amazon product pages we picked (or to an Amazon search when no product passed our checks).</p>`}
  <h2>Editorial independence</h2><p>No brand pays to be included. See our <a href="/methodology/">methodology</a>.</p></article>` }));


// ---------- Build a Stack ----------
{
  const evBest = slug => { const r = evRange(slug); return r[0] || null; };
  const data = { tag: HAS_TAG ? TAG : "", ing: {}, stacks: {} };
  for (const [slug, g] of Object.entries(ING)) {
    const P = picksOf(slug);
    const pk = p => p ? { asin:p.asin, brand:p.brand, title:p.title, img:p.image ? sized(p.image) : null, price:p.price, monthly:p.monthly, units:p.units, perDay:p.perDay, an:!!p.asNeeded } : null;
    const goals = goalsFor(slug).map(({ s, x }) => ({ id:s.id, name:s.name, ev:x.ev, claim:x.claim }));
    const cats = [...new Set(goalsFor(slug).map(o => o.s.group))];
    data.ing[slug] = { name:g.name, aka:g.aka || "", short:g.short, buy:g.buy, goals, cats, best:evBest(slug), tl:TIMELINES[slug],
      q: amazonUrl(g.q), prime: P ? pk(P.prime) : null, frugal: P ? pk(P.frugal) : null };
  }
  for (const s of STACKS) data.stacks[s.id] = { name:s.name, group:s.group, items:s.items.map(x => ({ ing:x.ing, tier:x.tier })) };
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const groupsB = [...new Set(STACKS.map(s => s.group))];
  const goalOpts = groupsB.map(gr => `<optgroup label="${esc(gr)}">${STACKS.filter(s => s.group === gr).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</optgroup>`).join("");
  const p = "/build/";
  emit(p, page({ path:p, title:"Build a Stack: combine ingredients, check safety and overlaps",
    desc:"Build your own supplement stack: add ingredients or load existing stacks, compare Prime vs Frugal Prime, see combined benefits, a week-by-week timeline, safety and overlap warnings, and a buy list you can share.",
    body:`<section class="hero small-hero"><h1>🧩 Build a Stack</h1><p>Combine any ingredients or start from our stacks. See the combined benefits, when effects are typically noticed, safety and overlap warnings, and a buy list you can copy or share.</p></section>
    <div class="builder">
      <div class="b-col" style="display:flex;flex-direction:column;gap:18px;min-width:0">
        <section class="b-panel" aria-labelledby="h-start"><h2 id="h-start">1. Start from a stack (optional)</h2>
          <div class="b-row"><label class="vh" for="bstacksel">Choose a stack</label><select id="bstacksel">${STACKS.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
          <label class="vh" for="btiersel">Tier</label><select id="btiersel"><option value="core">Essentials</option><option value="std" selected>Complete</option><option value="prem">Advanced</option></select>
          <button type="button" class="b-add" id="bload">Load into my stack</button></div>
          <p class="small muted">Load more than one stack to combine them. Duplicates are merged and flagged.</p></section>
        <section class="b-panel" aria-labelledby="h-add"><h2 id="h-add">2. Add ingredients</h2>
          <label class="vh" for="bq">Search ingredients</label><input class="search" id="bq" type="search" placeholder="Search ingredients (e.g. magnesium)…" autocomplete="off">
          <div class="b-filters"><label class="vh" for="bgoal">Filter by goal</label><select id="bgoal"><option value="">All goals</option>${goalOpts}</select>
          <label class="vh" for="bev">Filter by evidence</label><select id="bev"><option value="">Any evidence</option><option value="strong">Strong (best grade)</option><option value="moderate">Moderate (best grade)</option><option value="emerging">Emerging (best grade)</option></select></div>
          <ul class="b-list" id="blist"></ul></section>
        <section class="b-panel" aria-labelledby="h-mine"><h2 id="h-mine">3. Your stack <span class="small muted" id="bcount"></span></h2>
          <div class="b-row" style="margin-bottom:10px"><span class="small"><strong>Product picks:</strong></span><div class="seg" role="group" aria-label="Prime or Frugal Prime"><button type="button" data-mode="prime" aria-pressed="true">Prime</button><button type="button" data-mode="frugal" aria-pressed="false">Frugal Prime</button></div><button type="button" class="b-mini" id="bclear">Clear all</button></div>
          <ul class="b-stack" id="bstack"></ul></section>
      </div>
      <div class="b-results">
        <section class="b-panel" aria-labelledby="h-ben"><h2 id="h-ben">✨ Combined Benefits</h2><div id="bbenefits"></div></section>
        <section class="b-panel" aria-labelledby="h-tl"><h2 id="h-tl">🗓️ How Many Weeks to Expect</h2><div id="btimeline"></div></section>
        <section class="b-panel" aria-labelledby="h-safe"><h2 id="h-safe">🛡️ Safety &amp; Overlap Checker</h2><div id="bsafety"></div></section>
        <section class="b-panel" aria-labelledby="h-buy"><h2 id="h-buy">🛒 Your Buy List</h2><div id="bbuy"></div>
          <div class="b-copy"><button type="button" id="bcopy" disabled>Copy buy list</button><button type="button" id="bshare" class="alt" disabled>Copy shareable stack link</button></div><p class="b-status" id="bstatus" role="status" aria-live="polite"></p></section>
      </div>
    </div>
    <p class="small muted" style="margin-top:18px">Your current stack is encoded in the page URL so you can bookmark or share it. The URL includes your selected ingredient slugs; opening or reloading a shared link sends those values in the page request, and anyone with the link can see your selections. Share only if you're comfortable revealing them. Not medical advice.</p>
    <script type="application/json" id="sw-build-data">${json}</script>
    ${Object.keys(ING).map(tpl).join("")}`,
    jsonld:[{ "@context":"https://schema.org", "@type":"WebApplication", name:"Build a Stack", url:abs(p), applicationCategory:"HealthApplication", operatingSystem:"Any", description:"Build a custom supplement stack with evidence, timeline, safety checks and a buy list." }, crumbs([["Stacks","/"],["Build a Stack",p]])] }));
}

// ---------- 404, robots, sitemap ----------
write("/404.html", page({ path:"/404/", title:"Page not found", desc:"Page not found.", noindex:true, body:`<section class="hero"><h1>Page not found</h1><p><a href="/">Browse all stacks</a> or the <a href="/ingredients/">ingredients A–Z</a>.</p></section>` }));
write("/robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);
write("/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join("\n")}\n</urlset>\n`);
console.log(`Generated ${urls.length} pages (${STACKS.length} stacks, ${Object.keys(ING).length} ingredients) into ${OUT}. Affiliate tag: ${HAS_TAG ? TAG : "none"}`);
