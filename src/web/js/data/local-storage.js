// Listas de lotes e vistorias guardadas neste navegador, pelo id do lote no site (estável entre coletas).
export const WISHLIST_KEY = "leilao-veiculos-lista-desejos";
export const DISCARDED_KEY = "leilao-veiculos-descartados";

export function loadIds(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(ids) ? ids.filter(Number.isInteger) : []);
  } catch {
    return new Set();
  }
}

// Retorna false se o navegador bloquear o armazenamento (a lista continua valendo até recarregar a página).
export function saveIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}

export const INSPECTIONS_KEY = "leilao-veiculos-vistorias";

export function loadInspections(normalize) {
  try {
    const raw = JSON.parse(localStorage.getItem(INSPECTIONS_KEY) ?? "{}");
    const entries = raw && typeof raw === "object" && !Array.isArray(raw) ? Object.entries(raw) : [];
    return new Map(entries.filter(([key]) => Number.isInteger(Number(key))).map(([key, value]) => [Number(key), normalize(value)]));
  } catch {
    return new Map();
  }
}

export function saveInspections(inspections) {
  try {
    localStorage.setItem(INSPECTIONS_KEY, JSON.stringify(Object.fromEntries(inspections)));
    return true;
  } catch {
    return false;
  }
}
