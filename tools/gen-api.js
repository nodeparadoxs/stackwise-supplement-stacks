// Writes api/prices.js from tools/api-prices.template.js with the ASIN list from src/products.js
const fs = require("fs"), path = require("path");
const P = require("../src/products.js").ITEMS;
const asins = [...new Set(Object.values(P).flatMap(v => Object.values(v).map(p => p.asin)))].sort();
const out = fs.readFileSync(path.join(__dirname, "api-prices.template.js"), "utf8").replace("__ASINS__", JSON.stringify(asins));
fs.mkdirSync(path.join(__dirname, "..", "api"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "..", "api", "prices.js"), out);
console.log("api/prices.js:", asins.length, "ASINs");
