const { createFipeClient, FipeLimitError } = require("./fipe-client");
const { findBrand, rankModels, fuelCodes, parsePrice, GOOD_SCORE } = require("../domain/fipe-matcher");

const VEHICLE_TYPES = { Moto: "motorcycles", Carro: "cars", "Caminhão": "trucks" };

// Busca o valor FIPE de um veículo: marca → modelos existentes no ano-modelo → melhor correspondência → preço.
async function lookup(client, vehicle) {
  const type = VEHICLE_TYPES[vehicle.tipo];
  if (!type || !vehicle.anoModelo) return null;
  const brand = findBrand((await client.get(`/${type}/brands`)) ?? [], vehicle.marca);
  if (!brand) return null;
  // Procura nos combustíveis prováveis; um casamento bom encerra a busca, senão fica o melhor encontrado.
  let best = null;
  for (const fuel of fuelCodes(vehicle.combustivel)) {
    const yearId = `${vehicle.anoModelo}-${fuel}`;
    const models = await client.get(`/${type}/brands/${brand.code}/years/${yearId}/models`);
    const [candidate] = rankModels(vehicle.versao, Array.isArray(models) ? models : []);
    if (candidate && candidate.score > (best?.score ?? 0)) best = { ...candidate, yearId };
    if (best?.score >= GOOD_SCORE) break;
  }
  if (!best) return null;
  const price = await client.get(`/${type}/brands/${brand.code}/models/${best.model.code}/years/${best.yearId}`);
  const value = parsePrice(price?.price);
  if (value === null) return null;
  return {
    valor: value,
    modelo: price.model ?? best.model.name,
    marca: price.brand ?? brand.name,
    codigo: price.codeFipe ?? null,
    anoModelo: price.modelYear ?? vehicle.anoModelo,
    combustivel: price.fuel ?? null,
    referencia: price.referenceMonth ?? null,
    // Grau de semelhança entre o nome do leilão e o da FIPE (1 = todas as palavras coincidem).
    confianca: Math.round(Math.min(best.score, 1) * 100) / 100,
  };
}

const percentDifference = (value, fipe) =>
  value !== null && fipe ? Math.round(((value - fipe) / fipe) * 1000) / 10 : null;

// Acrescenta `fipe` e `fipeDiferenca` (% do valor atual em relação à FIPE) a cada veículo.
// Se o limite da API for atingido, os veículos restantes ficam sem FIPE e o motivo é registrado.
async function enrichWithFipe(data, { client = createFipeClient(), onProgress = () => {} } = {}) {
  const vehicles = data.veiculos;
  let error = null;
  let done = 0;
  try {
    for (const vehicle of vehicles) {
      if (!error) {
        try {
          vehicle.fipe = await lookup(client, vehicle);
        } catch (lookupError) {
          if (lookupError instanceof FipeLimitError) error = lookupError.message;
          else console.warn(`FIPE do lote ${vehicle.lote}: ${lookupError.message}`);
        }
      }
      vehicle.fipe ??= null;
      vehicle.fipeDiferenca = percentDifference(vehicle.valor, vehicle.fipe?.valor);
      onProgress({ etapa: "fipe", feitas: ++done, total: vehicles.length });
    }
  } finally {
    await client.save();
  }
  const found = vehicles.filter(vehicle => vehicle.fipe);
  data.fipe = {
    consultadoEm: new Date().toISOString(),
    referencia: found.find(vehicle => vehicle.fipe.referencia)?.fipe.referencia ?? null,
    encontrados: found.length,
    total: vehicles.length,
    erro: error,
  };
  return data;
}

module.exports = { enrichWithFipe, lookup, percentDifference };
