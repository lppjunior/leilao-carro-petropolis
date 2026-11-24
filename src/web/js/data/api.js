async function json(response, message) {
  if (!response.ok) throw new Error(`${message} (HTTP ${response.status})`);
  return response.json();
}

export async function fetchVehicles() {
  return json(await fetch("/api/veiculos", { cache: "no-store" }), "Falha ao carregar a lista");
}

export async function startCollection() {
  return json(await fetch("/api/coleta", { method: "POST" }), "Falha ao iniciar a coleta");
}

export async function fetchCollectionStatus() {
  return json(await fetch("/api/coleta", { cache: "no-store" }), "Falha ao consultar a coleta");
}
