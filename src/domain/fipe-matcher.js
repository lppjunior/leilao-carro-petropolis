// Casa marca/modelo do leilão com a tabela FIPE comparando palavras (tokens).

const fold = value => String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// Nomes da FIPE que diferem da marca normalizada no leilão.
const BRAND_ALIASES = {
  volkswagen: ["vw - volkswagen"],
  chevrolet: ["gm - chevrolet"],
  kia: ["kia motors"],
  chery: ["caoa chery/chery", "caoa chery"],
  asia: ["asia motors"],
};

const MIN_SCORE = 0.65;
// Acima disso a correspondência é aceita sem consultar outros combustíveis.
const GOOD_SCORE = 0.95;
// Opcionais e siglas que o leilão cita, mas a FIPE geralmente omite do nome; não contam na pontuação.
const NOISE = new Set(["abs", "cbs", "flex", "mix", "mt", "at", "aut", "mec"]);
// Carrocerias: uma versão "Weekend"/"Sedan" não mencionada no leilão perde o desempate.
const BODY_WORDS = new Set(["week", "weekend", "sedan", "sed", "sw", "furgao"]);
const BODY_PENALTY = 0.03;

const compact = text => fold(text).replace(/[^a-z0-9]/g, "");

// "Cg150 Titan-Ks" → ["cg", "150", "titan", "ks"]; "Xei18Vvt" → ["xei", "18", "vvt"]; "2.0" → "20".
function tokenize(text) {
  return fold(text)
    .replace(/(\d)[.,](\d)/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .flatMap(word => word.match(/[a-z]+|\d+/g) ?? [])
    .filter(Boolean);
}

function findBrand(brands, name) {
  const wanted = [fold(name), ...(BRAND_ALIASES[fold(name)] ?? [])];
  for (const candidate of wanted) {
    const exact = brands.find(brand => fold(brand.name) === candidate);
    if (exact) return exact;
  }
  return brands.find(brand => tokenize(brand.name).includes(fold(name))) ?? null;
}

function tokenMatch(token, fipeTokens) {
  if (fipeTokens.includes(token)) return 1;
  // Abreviações: "Esd" ↔ "ESDi", "Fx" ↔ "FXS". Números precisam ser iguais.
  if (/^[a-z]{2,}$/.test(token) && fipeTokens.some(other => other.startsWith(token) || (other.length >= 2 && token.startsWith(other)))) return 0.7;
  return 0;
}

// Pontua de 0 a 1 quanto das palavras do leilão aparecem no nome FIPE.
// A primeira palavra (família, ex. "Cg150", "J5", "Cb300F") precisa aparecer inteira no nome FIPE.
// Ela pesa 3; números (cilindrada, motor) e palavras com 3+ letras ("Titan", "Fan") pesam 2; siglas curtas, 1.
function scoreModel(version, fipeName) {
  const words = fold(version).split(/\s+/).filter(Boolean);
  const versionTokens = tokenize(version);
  if (!words.length || !compact(fipeName).includes(compact(words[0]))) return 0;
  const fipeTokens = tokenize(fipeName);
  const familySize = tokenize(words[0]).length;
  let total = 0;
  let matched = 0;
  versionTokens.forEach((token, index) => {
    if (index < familySize || NOISE.has(token)) return;
    const weight = /^\d+$/.test(token) || token.length >= 3 ? 2 : 1;
    total += weight;
    matched += weight * tokenMatch(token, fipeTokens);
  });
  const extras = fipeTokens.filter(token => !versionTokens.includes(token)).length;
  return (3 + matched) / (3 + total) - extras * 0.01;
}

function rankValue(candidate, versionTokens) {
  const bodyMismatch = tokenize(candidate.model.name).some(token => BODY_WORDS.has(token) && !versionTokens.includes(token));
  return candidate.score - (bodyMismatch ? BODY_PENALTY : 0);
}

// Modelos ordenados do mais provável ao menos provável (apenas os acima do mínimo).
function rankModels(version, models) {
  const versionTokens = tokenize(version);
  return models
    .map(model => ({ model, score: scoreModel(version, model.name) }))
    .filter(candidate => candidate.score >= MIN_SCORE)
    .sort((a, b) => rankValue(b, versionTokens) - rankValue(a, versionTokens) || a.model.name.length - b.model.name.length);
}

// Códigos de combustível do ano-modelo na FIPE (1 gasolina, 2 álcool, 3 diesel, 5 flex), do mais
// ao menos provável. O leilão às vezes registra como gasolina um veículo que a FIPE lista como flex.
function fuelCodes(fuel) {
  const value = fold(fuel);
  if (value.includes("diesel")) return [3];
  if (value.startsWith("flex")) return [5, 1];
  if (value === "alcool") return [2, 1, 5];
  return [1, 5];
}

// "R$ 8.441,00" → 8441
function parsePrice(text) {
  const match = /([\d.]+),(\d{2})/.exec(text ?? "");
  return match ? Number(`${match[1].replaceAll(".", "")}.${match[2]}`) : null;
}

module.exports = { tokenize, findBrand, rankModels, scoreModel, fuelCodes, parsePrice, MIN_SCORE, GOOD_SCORE };
