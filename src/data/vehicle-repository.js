const { readFile, writeFile, rename, mkdir, unlink } = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const { VEHICLES_FILE } = require("../config");
const { scrapeAuction } = require("./scraper");
const { enrichWithFipe } = require("./fipe-enricher");

// Coleta o site e acrescenta a FIPE (a FIPE com falha não impede a gravação dos lotes).
async function scrapeWithFipe(options) {
  return enrichWithFipe(await scrapeAuction(options), options);
}

function validate(data) {
  if (!data || !Array.isArray(data.veiculos)) throw new Error("Arquivo de veículos inválido");
  return data;
}

async function readVehicles(filePath = VEHICLES_FILE) {
  try {
    return validate(JSON.parse(await readFile(filePath, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Grava em arquivo temporário e renomeia: o JSON anterior só é substituído por uma coleta completa.
async function saveVehicles(data, filePath = VEHICLES_FILE) {
  validate(data);
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${randomUUID()}.tmp`);
  try {
    await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}

// Coleta única por processo: chamadas simultâneas compartilham a mesma execução.
function createCollector({ scrape = scrapeWithFipe, save = saveVehicles } = {}) {
  let running = null;
  let progress = { executando: false, etapa: null, feitas: 0, total: 0, erro: null, concluidaEm: null };

  // `fromLot` limita a coleta aos lotes a partir desse número; uma coleta em andamento é reaproveitada como está.
  function start({ fromLot = null } = {}) {
    if (running) return running;
    progress = { executando: true, etapa: "paginas", feitas: 0, total: 0, erro: null, concluidaEm: null };
    running = (async () => {
      try {
        const data = await scrape({ fromLot, onProgress: step => Object.assign(progress, step) });
        await save(data);
        progress.concluidaEm = data.coletadoEm;
        return data;
      } catch (error) {
        progress.erro = error.message;
        throw error;
      } finally {
        progress.executando = false;
        running = null;
      }
    })();
    return running;
  }

  return { start, status: () => ({ ...progress }) };
}

module.exports = { readVehicles, saveVehicles, createCollector };
