const { sendJson } = require("../http");

// Lê o JSON local; se ele ainda não existir, faz a primeira coleta no site.
async function listVehicles({ response, deps }) {
  try {
    const data = (await deps.readVehicles()) ?? (await deps.collector.start());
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
function startCollection({ response, deps }) {
  deps.collector.start().catch(error => console.error("Falha na coleta:", error));
  sendJson(response, 202, deps.collector.status());
}

module.exports = [
  { method: "GET", pattern: /^\/api\/veiculos$/, handler: listVehicles },
  { method: "GET", pattern: /^\/api\/coleta$/, handler: collectionStatus },
  { method: "POST", pattern: /^\/api\/coleta$/, handler: startCollection },
];
