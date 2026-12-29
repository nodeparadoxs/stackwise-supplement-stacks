// Vercel serverless function: GET /api/prices
// Live price / availability / image feed from the Amazon Creators API (successor to PA-API 5.0, retired 2026-05-15).
// GENERATED into api/prices.js by tools/gen-api.js (ASIN list is embedded from src/products.js). Do not edit api/prices.js by hand.
//
// Env vars (Vercel -> Project -> Settings -> Environment Variables):
//   CREATORS_CLIENT_ID, CREATORS_CLIENT_SECRET  Credential ID / Secret from Associates Central -> Tools -> Creators API
//   AFFILIATE_TAG                                Associates tag (partnerTag), e.g. mytag-20
//   CREATORS_CREDENTIAL_VERSION (optional)       3.1 (NA, default) | 3.2 (EU) | 3.2/3.3 pick the token endpoint
// Without credentials this returns 503 {live:false} and the site stays in its "relative cost only" mode.
//
// Caching: the response is cached at Vercel's CDN for 1 hour (s-maxage=3600) and may be served stale for up to 1 more hour while
// it revalidates, so data is never older than ~2 hours (Amazon allows caching for up to 24h and asks for hourly offers refreshes).
// The calls are paced at <= 1 request/second (the starting Creators API limit) and one refresh uses ~11 of the 8,640 daily calls.
const ASINS = ["B0000DJAPU","B0000DJASS","B00012NGIA","B00029F4SM","B0002IHEX6","B0002ZH83A","B0006NZPGA","B00093D2NU","B0009DTKJU","B000BD0RT0","B000FGWDL8","B000FGXNXA","B000FGZG3A","B000FGZG4O","B000GIPJ16","B000I4FCAG","B000KJPPTC","B000MGWI02","B000PWGDZ4","B000PYF8VM","B000QIY5GG","B000VYVU9K","B0013I4WJS","B0013OQEHU","B0013OQEO8","B0013OVVFA","B0013OVZJW","B0013OW0NC","B0013OW4WE","B0013OXABS","B0013OXFF4","B0013OXFTU","B0013OXII8","B0016BX8O2","B0016RNX2S","B001716MNK","B00172XUWU","B0019LPNLK","B001DAYJOY","B001DNV5CA","B001ES8FYU","B001F0R6BU","B001F1PPTO","B002BKW1YA","B002CQU54Q","B002RWUNYM","B002Y27JYM","B003O1GK6A","B003VT3YP0","B0043ZLTT4","B004INBW52","B004JO4EFU","B004U3Y8NI","B0054RNNQM","B0058HWV9S","B005BU2KRU","B005D0DTS2","B005DEK990","B005NKRJWE","B005P0U7TY","B0064QN3NU","B0072POIB8","B008I2JVB6","B008YDH4HM","B009KTUGSS","B00A2FZF0S","B00FL3H9NM","B00IM56K0O","B00J2GBIU4","B00K6JUG4K","B00L9TK484","B00PM08H62","B00QSDOM0M","B00TP54IFO","B00TXY32FY","B00XQ2XGAA","B00Z7OIKXS","B010RIW67O","B012BDHRSQ","B014MHI0P8","B01AYZ9G3M","B01D6AQQQC","B01D8V0962","B01EVOOBIW","B01EVVQX9U","B01LZV18FL","B06XKWQ5NW","B072LD2NZ7","B073RP5GGB","B075NFKLRJ","B076XDRNWH","B07978VPPH","B0797BLW59","B0797DQTVZ","B0797H3VQS","B0797NSHQX","B079GH6V2Z","B079K32QB6","B07BTGCJTW","B07DJL1PJT","B07DX89ZHN","B07FSWT7ZZ","B07RFZ8TX2","B07TD6KJS3","B07W4MLXL7","B0842DJJYC","B084JVN2VT","B085LR9BM2","B0889HVGNQ","B089NB9KRH","B08JQQ2RM4","B08WPXPTD8","B08XP3JG38","B08YS9T41V","B09DGTBBSF","B09FYFM7N3","B09TM2LTM5","B0BC27QBGQ","B0BT2TW1WG","B0CPNZMG5B","B0CQ32D39X","B0CT6LK1JS","B0CVNDCTNT","B0CZC9FF8S","B0D6X12V7X","B0GVTHH53W","B0HMY2X78H"];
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

// Pick the buy-box listing (else the first New listing). Returns a compact record.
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

module.exports = async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin");
  if (!["GET", "HEAD"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "method not allowed" });
  }
  const id = process.env.CREATORS_CLIENT_ID, secret = process.env.CREATORS_CLIENT_SECRET, tag = (process.env.AFFILIATE_TAG || "").trim();
  if (!id || !secret || !tag) { res.setHeader("Cache-Control", "no-store"); return res.status(503).json({ live: false, reason: "not configured" }); }
  try {
    const { items, errors } = await refresh(id, secret, tag, process.env.CREATORS_CREDENTIAL_VERSION || "3.1");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=3600");
    return res.status(200).json({ live: true, generatedAt: new Date().toISOString(), count: Object.keys(items).length, errors: errors.length, items });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ live: false, reason: "upstream unavailable" });
  }
};
module.exports._test = { compact };
