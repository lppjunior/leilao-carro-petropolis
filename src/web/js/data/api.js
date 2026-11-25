async function json(response, message) {
  if (!response.ok) throw new Error(`${message} (HTTP ${response.status})`);
  return response.json();
}

// Na versão estática (npm run build) não há servidor: os dados vêm de um arquivo publicado junto com a página.
export const isStaticSite = () => document.querySelector('meta[name="app-mode"]')?.content === "static";

export async function fetchVehicles() {
  const url = isStaticSite() ? "/veiculos.json" : "/api/veiculos";
  return json(await fetch(url, { cache: "no-store" }), "Falha ao carregar a lista");
}

export async function startCollection() {
  return json(await fetch("/api/coleta", { method: "POST" }), "Falha ao iniciar a coleta");
}

export async function fetchCollectionStatus() {
  return json(await fetch("/api/coleta", { cache: "no-store" }), "Falha ao consultar a coleta");
}
