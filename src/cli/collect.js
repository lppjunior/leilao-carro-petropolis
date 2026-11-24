// Coleta todos os lotes do leilão, consulta a FIPE e grava data/veiculos.json.
// Uso: npm run coletar   (LEILAO_ID=172 por padrão)
const { VEHICLES_FILE, AUCTION_ID } = require("../config");
const { scrapeAuction } = require("../data/scraper");
const { saveVehicles } = require("../data/vehicle-repository");
const { enrichWithFipe } = require("../data/fipe-enricher");
const { createProgressReporter } = require("./progress");

(async () => {
  console.log(`Coletando o leilão ${AUCTION_ID}...`);
  const report = createProgressReporter();
  const data = await scrapeAuction({ onProgress: report });
  await enrichWithFipe(data, { onProgress: report });
  report.done();
  await saveVehicles(data);
  console.log(`${data.veiculos.length} veículos (${data.paginas} páginas) gravados em ${VEHICLES_FILE}`);
  console.log(`FIPE encontrada para ${data.fipe.encontrados} de ${data.fipe.total} veículos.`);
  if (data.fipe.erro) console.warn(data.fipe.erro);
  if (data.falhas.length) {
    console.warn(`${data.falhas.length} lote(s) não puderam ser lidos:`);
    for (const failure of data.falhas) console.warn(`  ${failure.url}: ${failure.erro}`);
  }
  if (data.falhas.length || data.fipe.erro) process.exitCode = 1;
})().catch(error => {
  console.error("\nFalha na coleta:", error.message);
  process.exit(1);
});
