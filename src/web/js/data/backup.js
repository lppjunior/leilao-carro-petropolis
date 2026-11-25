import { isEmptyInspection, mergeInspections, normalizeInspection } from "../domain/inspection.js";

const APP = "leilao-veiculos";
const VERSION = 1;

const ids = value => (Array.isArray(value) ? [...new Set(value.filter(Number.isInteger))] : []);

// Arquivo com tudo o que é guardado neste navegador. `lotes` só ajuda a ler o arquivo; é ignorado ao importar.
export function buildBackup({ wishlist, discarded, inspections, vehicles }) {
  const byId = new Map(vehicles.map(vehicle => [vehicle.id, vehicle]));
  const referenced = new Set([...wishlist, ...discarded, ...inspections.keys()]);
  const lotes = {};
  for (const id of referenced) {
    const vehicle = byId.get(id);
    if (vehicle) lotes[id] = { lote: vehicle.lote, tipo: vehicle.tipo, veiculo: `${vehicle.marca} ${vehicle.versao}`, placa: vehicle.placa };
  }
  return {
    app: APP,
    versao: VERSION,
    exportadoEm: new Date().toISOString(),
    listaDesejos: [...wishlist],
    descartados: [...discarded],
    vistorias: Object.fromEntries(inspections),
    lotes,
  };
}

// Lança um Error com mensagem para o usuário se o arquivo não for um backup válido.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("O arquivo não é um JSON válido.");
  }
  if (!data || data.app !== APP) throw new Error("O arquivo não é um backup deste sistema.");
  if (data.versao > VERSION) throw new Error("O arquivo foi gerado por uma versão mais nova do sistema.");
  const discarded = new Set(ids(data.descartados));
  // Desejar e descartar se excluem; no conflito vale a lista de desejos.
  const wishlist = new Set(ids(data.listaDesejos));
  for (const id of wishlist) discarded.delete(id);
  const inspections = new Map();
  for (const [key, raw] of Object.entries(data.vistorias && typeof data.vistorias === "object" ? data.vistorias : {})) {
    const id = Number(key);
    const inspection = normalizeInspection(raw);
    if (Number.isInteger(id) && !isEmptyInspection(inspection)) inspections.set(id, inspection);
  }
  return { wishlist, discarded, inspections };
}

// Soma o arquivo importado aos dados deste navegador; nada local é apagado.
// Desejar e descartar se excluem: um lote desejado em qualquer lado fica na lista de desejos.
export function mergeBackup(local, imported) {
  const wishlist = new Set([...local.wishlist, ...imported.wishlist]);
  const discarded = new Set([...local.discarded, ...imported.discarded].filter(id => !wishlist.has(id)));
  const inspections = new Map(local.inspections);
  for (const [id, inspection] of imported.inspections) {
    inspections.set(id, inspections.has(id) ? mergeInspections(inspections.get(id), inspection) : inspection);
  }
  return { wishlist, discarded, inspections };
}
