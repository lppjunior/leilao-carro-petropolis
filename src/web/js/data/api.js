async function json(response, message) {
  if (!response.ok) throw new Error(`${message} (HTTP ${response.status})`);
  return response.json();
}

// Na versão estática (npm run build) não há servidor: os dados vêm de um arquivo publicado junto com a página.
export const isStaticSite = () => document.querySelector('meta[name="app-mode"]')?.content === "static";

// `fromLot` limita a coleta no site aos lotes a partir desse número (null = todos).
const withFromLot = (path, fromLot) => (fromLot ? `${path}?aPartirDoLote=${fromLot}` : path);

export async function fetchVehicles(fromLot = null) {
  const url = isStaticSite() ? "/veiculos.json" : withFromLot("/api/veiculos", fromLot);
  return json(await fetch(url, { cache: "no-store" }), "Falha ao carregar a lista");
}

export async function startCollection(fromLot = null) {
  return json(await fetch(withFromLot("/api/coleta", fromLot), { method: "POST" }), "Falha ao iniciar a coleta");
}

export async function fetchCollectionStatus() {
  return json(await fetch("/api/coleta", { cache: "no-store" }), "Falha ao consultar a coleta");
}
