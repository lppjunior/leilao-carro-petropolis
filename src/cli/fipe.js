// Acrescenta o valor FIPE aos veículos de data/veiculos.json, sem coletar o site de novo.
// Uso: npm run fipe   (FIPE_TOKEN opcional amplia o limite diário da API)
const { VEHICLES_FILE } = require("../config");
const { readVehicles, saveVehicles } = require("../data/vehicle-repository");
const { enrichWithFipe } = require("../data/fipe-enricher");
const { createProgressReporter } = require("./progress");

(async () => {
  const data = await readVehicles();
  if (!data) throw new Error(`Arquivo não encontrado: ${VEHICLES_FILE}. Rode antes "npm run coletar".`);
  console.log(`Consultando a FIPE para ${data.veiculos.length} veículos...`);
  const report = createProgressReporter();
  await enrichWithFipe(data, { onProgress: report });
  report.done();
  await saveVehicles(data);
  const { encontrados, total, referencia, erro } = data.fipe;
  console.log(`FIPE encontrada para ${encontrados} de ${total} veículos (referência: ${referencia ?? "—"}).`);
  if (erro) {
    console.warn(erro);
    process.exitCode = 1;
  }
})().catch(error => {
  console.error("\nFalha ao consultar a FIPE:", error.message);
  process.exit(1);
});
