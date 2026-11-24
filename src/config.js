const path = require("node:path");

const ROOT_DIR = path.join(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");

module.exports = {
  HOST: "127.0.0.1",
  PORT: Number(process.env.PORT) || 8001,
  WEB_ROOT: path.join(__dirname, "web"),
  SITE_URL: "https://www.sevidanesleiloeira.com.br",
  AUCTION_ID: process.env.LEILAO_ID || "172",
  VEHICLES_FILE: path.join(DATA_DIR, "veiculos.json"),
  // Coleta educada: poucas requisições simultâneas e pausa entre elas.
  SCRAPE_CONCURRENCY: 3,
  SCRAPE_DELAY_MS: 250,
  SCRAPE_MAX_PAGES: 60,
  // API pública da tabela FIPE (Parallelum). Sem token: ~500 consultas por dia.
  FIPE_API_URL: process.env.FIPE_API_URL || "https://fipe.parallelum.com.br/api/v2",
  FIPE_TOKEN: process.env.FIPE_TOKEN || "",
  FIPE_CACHE_FILE: path.join(DATA_DIR, "fipe-cache.json"),
  FIPE_CACHE_DAYS: 20,
  FIPE_DELAY_MS: 400,
};
