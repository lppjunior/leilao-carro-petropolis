const { AUCTION_ID, SCRAPE_CONCURRENCY, SCRAPE_DELAY_MS, SCRAPE_MAX_PAGES, SITE_URL } = require("../config");
const { fetchHtml: defaultFetchHtml } = require("./sevidanes-client");
const { parseListing, parseLotPage } = require("./page-parsers");
const { createVehicle, summarizeAuction } = require("../domain/vehicle");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Executa `worker` para cada item com no máximo `limit` tarefas simultâneas.
async function mapLimited(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function collectLotPaths(auctionId, fetchHtml, onProgress) {
  const listingPath = page => `/leiloes/${auctionId}?page=${page}`;
  const first = parseListing(await fetchHtml(listingPath(1)));
  const totalPages = Math.min(first.totalPages, SCRAPE_MAX_PAGES);
  const paths = new Set(first.lotPaths);
  onProgress({ etapa: "paginas", feitas: 1, total: totalPages });
  for (let page = 2; page <= totalPages; page++) {
    await sleep(SCRAPE_DELAY_MS);
    parseListing(await fetchHtml(listingPath(page))).lotPaths.forEach(path => paths.add(path));
    onProgress({ etapa: "paginas", feitas: page, total: totalPages });
  }
  return { totalPages, paths: [...paths] };
}

// Percorre todas as páginas do leilão e visita cada lote. Lotes com falha são relatados, não abortam a coleta.
async function scrapeAuction({ auctionId = AUCTION_ID, fetchHtml = defaultFetchHtml, onProgress = () => {} } = {}) {
  const { totalPages, paths } = await collectLotPaths(auctionId, fetchHtml, onProgress);
  const failures = [];
  let done = 0;
  let auction = null;
  const vehicles = await mapLimited(paths, SCRAPE_CONCURRENCY, async path => {
    try {
      await sleep(SCRAPE_DELAY_MS);
      const page = parseLotPage(await fetchHtml(path));
      auction ??= page.auction;
      return createVehicle(page.lot, { url: new URL(path, SITE_URL).href, photos: page.photos });
    } catch (error) {
      failures.push({ url: path, erro: error.message });
      return null;
    } finally {
      onProgress({ etapa: "lotes", feitas: ++done, total: paths.length });
    }
  });
  const list = vehicles.filter(Boolean).sort((a, b) => a.lote - b.lote);
  if (!list.length) throw new Error("Nenhum lote foi coletado");
  return {
    leilao: summarizeAuction(auction, auctionId),
    coletadoEm: new Date().toISOString(),
    paginas: totalPages,
    falhas: failures,
    veiculos: list,
  };
}

module.exports = { scrapeAuction, mapLimited };
