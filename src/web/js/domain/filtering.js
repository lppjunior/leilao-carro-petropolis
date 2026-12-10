import { normalize } from "./text.js";

export const RANKING_SIZE = 20;

// Filtros de seleção múltipla, na ordem em que um restringe as opções do seguinte.
export const FACETS = [
  { key: "tipo", value: v => v.tipo },
  { key: "marca", value: v => v.marca },
  { key: "modelo", value: v => v.key.modelo, label: v => `${v.marca} ${v.modelo}` },
  { key: "cor", value: v => v.cor },
  { key: "combustivel", value: v => v.combustivel },
];

export const SORTS = {
  lote: (a, b) => a.lote - b.lote,
  loteDesc: (a, b) => b.lote - a.lote,
  menorValor: (a, b) => a.valor - b.valor || a.lote - b.lote,
  maiorValor: (a, b) => b.valor - a.valor || a.lote - b.lote,
  // Sem FIPE vão para o fim.
  maiorDescontoFipe: (a, b) => (a.fipeDiferenca ?? Infinity) - (b.fipeDiferenca ?? Infinity) || a.lote - b.lote,
  maisNovo: (a, b) => (b.anoModelo ?? 0) - (a.anoModelo ?? 0) || a.valor - b.valor,
  maisAntigo: (a, b) => (a.anoModelo ?? 9999) - (b.anoModelo ?? 9999) || a.valor - b.valor,
  maisLances: (a, b) => b.totalLances - a.totalLances || a.lote - b.lote,
  menosLances: (a, b) => a.totalLances - b.totalLances || a.valor - b.valor,
  maiorAgio: (a, b) => agio(b) - agio(a) || a.lote - b.lote,
};

// Quanto o valor atual já subiu em relação à avaliação (0 = ainda na avaliação).
export function agio(vehicle) {
  return vehicle.avaliacao ? vehicle.valor / vehicle.avaliacao - 1 : 0;
}

const inSet = (selected, value) => !selected?.size || selected.has(value);
const atLeast = (limit, value) => limit === null || (value !== null && value >= limit);
const atMost = (limit, value) => limit === null || (value !== null && value <= limit);

// "Lote 78" (também "lote nº 78" ou a faixa "lote 20-25") busca o número exato do lote; o restante do
// texto continua como busca livre. A palavra "lote" sozinha é ignorada para não esvaziar o resultado ao digitar.
const LOT_PATTERN = /\bLOTE\b(?:\s*N[O°.]*(?!\w))?(?:\s*(\d+)(?:\s*-\s*(\d+))?)?/g;

export function parseSearch(text) {
  const lots = [];
  const rest = normalize(text).replace(LOT_PATTERN, (_, start, end = start) => {
    if (start !== undefined) lots.push([Math.min(start, end), Math.max(start, end)]);
    return " ";
  });
  return { lots, terms: rest.split(/\s+/).filter(Boolean) };
}

const inLots = (ranges, lote) => !ranges.length || ranges.some(([start, end]) => lote >= start && lote <= end);

export function hasValidRanges({ minYear, maxYear, minPrice, maxPrice }) {
  return !(minYear !== null && maxYear !== null && minYear > maxYear) &&
    !(minPrice !== null && maxPrice !== null && minPrice > maxPrice);
}

function matchesNotes(vehicle, criteria) {
  if (criteria.cleanOnly && vehicle.ressalvas.length) return false;
  return !criteria.notes?.size || vehicle.notes.some(note => criteria.notes.has(note));
}

// "all" esconde os descartados; "wishlist" e "discarded" mostram somente a lista escolhida.
function matchesList(vehicle, { list = "all", wishlist, discarded }) {
  if (list === "wishlist") return Boolean(wishlist?.has(vehicle.id));
  const isDiscarded = Boolean(discarded?.has(vehicle.id));
  return list === "discarded" ? isDiscarded : !isDiscarded;
}

// Critérios fora das seleções múltiplas (busca, faixas e caixas de seleção).
function matchesScalars(vehicle, criteria) {
  const { lots, terms } = parseSearch(criteria.search);
  return terms.every(term => vehicle.search.includes(term)) &&
    inLots(lots, vehicle.lote) &&
    atLeast(criteria.minYear, vehicle.anoModelo) &&
    atMost(criteria.maxYear, vehicle.anoModelo) &&
    atLeast(criteria.minPrice, vehicle.valor) &&
    atMost(criteria.maxPrice, vehicle.valor) &&
    (!criteria.noBidsOnly || vehicle.totalLances === 0) &&
    matchesList(vehicle, criteria) &&
    matchesNotes(vehicle, criteria);
}

function matchesFacets(vehicle, criteria, skip) {
  return FACETS.every(facet => facet.key === skip || inSet(criteria[facet.key], facet.value(vehicle)));
}

// Seleções do mesmo filtro combinam com "ou"; filtros diferentes, com "e".
export function filterVehicles(vehicles, criteria) {
  const sort = SORTS[criteria.sort] ?? SORTS.lote;
  return vehicles.filter(v => matchesScalars(v, criteria) && matchesFacets(v, criteria)).sort(sort);
}

// Opções de cada filtro com a contagem de veículos que restariam ao marcá-las.
// Tipo → marca → modelo formam uma cascata; cor e combustível consideram todos os demais filtros.
export function buildFacetOptions(vehicles, criteria) {
  const base = vehicles.filter(v => matchesScalars(v, criteria));
  const options = {};
  FACETS.forEach((facet, index) => {
    const cascade = index <= 2 ? FACETS.slice(0, index) : FACETS.filter(other => other !== facet);
    const pool = base.filter(v => cascade.every(other => inSet(criteria[other.key], other.value(v))));
    const counts = new Map();
    for (const vehicle of pool) {
      const value = facet.value(vehicle);
      const entry = counts.get(value) ?? { value, label: facet.label?.(vehicle) ?? value, count: 0 };
      entry.count++;
      counts.set(value, entry);
    }
    options[facet.key] = [...counts.values()];
  });
  const notes = new Map();
  for (const vehicle of base.filter(v => matchesFacets(v, criteria))) {
    for (const note of vehicle.notes) notes.set(note, (notes.get(note) ?? 0) + 1);
  }
  options.notes = [...notes].map(([value, count]) => ({ value, label: value, count }));
  return options;
}

export function cheapest(filtered, limit = RANKING_SIZE) {
  return [...filtered].sort(SORTS.menorValor).slice(0, limit);
}

export function rangeOf(vehicles, read) {
  const values = vehicles.map(read).filter(value => value !== null && value !== undefined);
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : null;
}
