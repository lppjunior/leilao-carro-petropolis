const { sendJson } = require("../http");

const FROM_LOT_PARAM = "aPartirDoLote";

// Lê `?aPartirDoLote=N` (inteiro positivo). Ausente ou vazio = todos os lotes; inválido = undefined.
function readFromLot(url) {
  const raw = url.searchParams.get(FROM_LOT_PARAM);
  if (raw === null || raw === "") return null;
  return /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : undefined;
}

function rejectInvalidFromLot(response) {
  sendJson(response, 400, { erro: "O parâmetro aPartirDoLote deve ser um número inteiro positivo." });
}

// Lê o JSON local; se ele ainda não existir, faz a primeira coleta no site.
async function listVehicles({ response, url, deps }) {
  const fromLot = readFromLot(url);
  if (fromLot === undefined) return rejectInvalidFromLot(response);
  try {
    const data = (await deps.readVehicles()) ?? (await deps.collector.start({ fromLot }));
    sendJson(response, 200, data);
  } catch (error) {
    console.error("Não foi possível carregar os veículos:", error);
    sendJson(response, 502, { erro: "Não foi possível carregar a lista de veículos. Tente novamente." });
  }
}

function collectionStatus({ response, deps }) {
  sendJson(response, 200, deps.collector.status());
}

// Inicia uma nova coleta em segundo plano; o andamento é consultado em GET /api/coleta.
function startCollection({ response, url, deps }) {
  const fromLot = readFromLot(url);
  if (fromLot === undefined) return rejectInvalidFromLot(response);
  deps.collector.start({ fromLot }).catch(error => console.error("Falha na coleta:", error));
  sendJson(response, 202, deps.collector.status());
}

module.exports = [
  { method: "GET", pattern: /^\/api\/veiculos$/, handler: listVehicles },
  { method: "GET", pattern: /^\/api\/coleta$/, handler: collectionStatus },
  { method: "POST", pattern: /^\/api\/coleta$/, handler: startCollection },
];
