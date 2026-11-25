// Listas de lotes guardadas neste navegador, pelo id do lote no site (estável entre coletas).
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
