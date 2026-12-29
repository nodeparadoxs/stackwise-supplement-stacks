// Cloudflare Worker for StackWise: serves the static site (Workers Static Assets) and the
// /api/prices/ live-price endpoint (Amazon Creators API). Ported from api/prices.js (Vercel version).
//
// Secrets / vars (Cloudflare dashboard -> Workers & Pages -> stackwise-supplement-stacks -> Settings -> Variables and Secrets):
//   CREATORS_CLIENT_ID, CREATORS_CLIENT_SECRET   Credential ID / Secret from Associates Central -> Tools -> Creators API
//   CREATORS_CREDENTIAL_VERSION (optional)       3.1 (North America, default) | 3.2 (EU) | 3.3 (Far East)
//   AFFILIATE_TAG (optional)                     defaults to "stackwise-20"
// Without credentials the endpoint returns 503 {live:false} and the site stays in relative-cost mode.
// Successful responses are cached at the edge for 1 hour; a daily cron trigger refreshes the cache.
import { ASINS } from "./asins.js";

const MARKETPLACE = "www.amazon.com";
const TOKEN_URL = { "3.1": "https://api.amazon.com/auth/o2/token", "3.2": "https://api.amazon.co.uk/auth/o2/token", "3.3": "https://api.amazon.co.jp/auth/o2/token" };
const API = "https://creatorsapi.amazon/catalog/v1/getItems";
const RESOURCES = ["images.primary.medium", "itemInfo.title", "offersV2.listings.price", "offersV2.listings.availability", "offersV2.listings.condition", "offersV2.listings.isBuyBoxWinner", "offersV2.listings.merchantInfo"];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tokenCache = null;

async function getToken(id, secret, version) {
  if (tokenCache && tokenCache.exp > Date.now() + 60000) return tokenCache.token;
  const r = await fetch(TOKEN_URL[version] || TOKEN_URL["3.1"], { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: id, client_secret: secret, scope: "creatorsapi::default" }) });
  if (!r.ok) throw new Error("token " + r.status);
  const j = await r.json();
  tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tokenCache.token;
}

async function getItems(token, tag, ids, attempt = 0) {
  const r = await fetch(API, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "x-marketplace": MARKETPLACE },
    body: JSON.stringify({ itemIds: ids, itemIdType: "ASIN", marketplace: MARKETPLACE, partnerTag: tag, condition: "New", resources: RESOURCES }) });
  if ((r.status === 429 || r.status >= 500) && attempt < 3) { await sleep(1500 * (attempt + 1)); return getItems(token, tag, ids, attempt + 1); }
  if (r.status === 401 && attempt < 1) { tokenCache = null; throw Object.assign(new Error("401"), { retryToken: true }); }
  if (!r.ok) throw new Error("getItems " + r.status);
  return r.json();
}

function safeImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      ["m.media-amazon.com", "images-na.ssl-images-amazon.com"].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

function compact(item) {
  const L = (item.offersV2 && item.offersV2.listings) || [];
  const l = L.find(x => x.isBuyBoxWinner) || L[0];
  const img = item.images && item.images.primary && (item.images.primary.medium || item.images.primary.small || item.images.primary.large);
  const out = { image: safeImage(img?.url), title: item.itemInfo?.title?.displayValue ?? null };
  const money = l?.price?.money;
  // The US storefront supports USD only; do not forward upstream display
  // markup or coerce arbitrary values into a price used in HTML.
  if (money && typeof money.amount === "number" && Number.isFinite(money.amount) && money.amount > 0 && money.currency === "USD") {
    out.price = money.amount; out.display = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(money.amount); out.currency = "USD";
    out.availability = l.availability?.type || "IN_STOCK"; out.seller = l.merchantInfo?.name || null;
  } else out.availability = "UNAVAILABLE";
  return out;
}

async function refresh(id, secret, tag, version) {
  let token = await getToken(id, secret, version);
  const items = {}, errors = [];
  for (let i = 0; i < ASINS.length; i += 10) {
    const ids = ASINS.slice(i, i + 10);
    if (i) await sleep(1100);
    let j;
    try { j = await getItems(token, tag, ids); } catch (e) { if (e.retryToken) { token = await getToken(id, secret, version); j = await getItems(token, tag, ids); } else throw e; }
    const list = ((j.itemResults || j.itemsResult || {}).items) || [];
    for (const it of list) items[it.asin] = compact(it);
    for (const e of j.errors || []) errors.push(e.code || "error");
  }
  return { items, errors };
}

const json = (obj, status, cache, extra = {}) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache,
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "strict-origin", ...extra }
});

async function prices(request, env, ctx, force) {
  const id = env.CREATORS_CLIENT_ID, secret = env.CREATORS_CLIENT_SECRET, tag = (env.AFFILIATE_TAG || "stackwise-20").trim();
  if (!id || !secret || !tag) return json({ live: false, reason: "not configured" }, 503, "no-store");
  const cache = caches.default;
  const key = new Request(new URL("/api/prices/", request.url).origin + "/api/prices/", { method: "GET" });
  if (!force) { const hit = await cache.match(key); if (hit) return hit; }
  try {
    const { items, errors } = await refresh(id, secret, tag, env.CREATORS_CREDENTIAL_VERSION || "3.1");
    const res = json({ live: true, generatedAt: new Date().toISOString(), count: Object.keys(items).length, errors: errors.length, items }, 200, "public, max-age=300, s-maxage=3600");
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return json({ live: false, reason: "upstream unavailable" }, 502, "no-store");
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/prices" || url.pathname === "/api/prices/") {
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method not allowed" }, 405, "no-store", { Allow: "GET, HEAD" });
      const response = await prices(request, env, ctx, false);
      return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "not found" }, 404, "no-store");
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(prices(new Request("https://stackwise.internal/api/prices/"), env, ctx, true).then(r => r.text()));
  }
};

export { compact }; // pure helper exercised by the local test suite
