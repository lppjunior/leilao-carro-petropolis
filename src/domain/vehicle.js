// Converte o JSON de um lote do site em um registro de veículo normalizado.

const CATEGORY_LABELS = { motos: "Moto", carros: "Carro", caminhoes: "Caminhão", onibus: "Ônibus", utilitarios: "Utilitário" };

const BRAND_ALIASES = {
  VW: "Volkswagen", VOLKSWAGEN: "Volkswagen",
  CHEV: "Chevrolet", GM: "Chevrolet", CHEVROLET: "Chevrolet",
  "M.BENZ": "Mercedes-Benz", MBENZ: "Mercedes-Benz", "MERCEDES-BENZ": "Mercedes-Benz",
  SSANGYONG: "SsangYong", JAC: "JAC", BMW: "BMW", KIA: "Kia", MMC: "Mitsubishi",
};
// Montadoras/importadoras que aparecem antes da marca real ("Jta/Suzuki En125").
const ASSEMBLERS = new Set(["JTA", "I", "IMP"]);
const UPPERCASE_MODELS = new Set(["PCX", "YBR", "XRE", "NXR", "CBR", "XTZ", "CRF", "CBX", "NMAX", "HB20"]);

const FUELS = {
  "ALCO/GASOL": "Flex",
  "GASOLINA/ALCOOL": "Flex",
  "GASOLINA/ALCOOL/GAS NATURAL": "Flex/GNV",
  "GASOLINA/GNV": "Gasolina/GNV",
  ALCOOL: "Álcool",
};

const NOTES = [
  ["Sem placa no físico", /sem placa no f[ií]sico/i],
  ["Placa adulterada/divergente", /adulterad|n[ãa]o pertence ao ve[ií]culo/i],
  ["Outro estado", /outro estado/i],
  ["Primeiro emplacamento", /primeiro emplacamento/i],
  ["Sem motor / motor irregular", /sem motor|motor pertence|motor n[ãa]o/i],
  ["Parcialmente depenado", /depenad/i],
  ["Gravação/vidros com ressalva", /grava[çc][ãa]o|codifica[çc][ãa]o/i],
  ["Reparo/avaria", /reparo|solda|avaria|sinistr/i],
];

const fold = value => value.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().trim();
const titleCase = word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
const money = value => {
  const number = Number(value);
  return Number.isFinite(number) && value !== null && value !== "" ? Math.round(number * 100) / 100 : null;
};

function brandName(raw) {
  const key = fold(raw);
  return BRAND_ALIASES[key] ?? raw.split("-").map(titleCase).join("-");
}

// "I/Ford Focus Ghia" → { marca: "Ford", versao: "Focus Ghia", importado: true }
function splitTitle(title) {
  let parts = title.split("/").map(part => part.trim()).filter(Boolean);
  let imported = false;
  while (parts.length > 1 && ASSEMBLERS.has(fold(parts[0]))) {
    imported ||= ["I", "IMP"].includes(fold(parts[0]));
    parts = parts.slice(1);
  }
  let brand;
  let version;
  if (parts.length > 1) {
    brand = parts[0];
    version = parts.slice(1).join("/");
  } else {
    // Sem barra restante ("Chery Tiggo 2.0"): a primeira palavra é a marca.
    const [first, ...rest] = (parts[0] ?? "").split(/\s+/);
    brand = first;
    version = rest.join(" ");
  }
  return { marca: brand ? brandName(brand) : "Não informada", versao: version.trim(), importado: imported };
}

// Família do modelo: "Cg150 Titan" e "Cg 160 Fan" → "CG"; "206 14 Feline" → "206"; "A 160" → "A 160".
function modelFamily(version) {
  const tokens = version.split(/\s+/).filter(Boolean);
  if (!tokens.length) return "Não informado";
  const letters = /^[\p{L}.]+/u.exec(tokens[0])?.[0] ?? "";
  let family = letters || tokens[0];
  if (letters.length === 1) family = tokens[0].length > 1 ? tokens[0] : tokens.slice(0, 2).join(" ");
  if (family.length <= 2 || UPPERCASE_MODELS.has(fold(family))) return family.toUpperCase();
  return /\d/.test(family) ? family.toUpperCase() : titleCase(family);
}

function parseYears(value) {
  const match = /(\d{4})\s*\/\s*(\d{4})/.exec(value ?? "");
  if (match) return { anoFabricacao: Number(match[1]), anoModelo: Number(match[2]) };
  const single = /(\d{4})/.exec(value ?? "");
  return single ? { anoFabricacao: Number(single[1]), anoModelo: Number(single[1]) } : { anoFabricacao: null, anoModelo: null };
}

function labeledValue(parts, label) {
  const pattern = new RegExp(`^${label}\\s*:\\s*`, "i");
  const part = parts.find(item => pattern.test(item));
  return part ? part.replace(pattern, "").trim() : "";
}

function normalizeFuel(value) {
  if (!value) return "Não informado";
  return FUELS[fold(value)] ?? titleCase(value);
}

// Ex.: "Honda/Biz 125 Ks | KXZ3D45/RJ | 2009/2009 | Chassi: ... | Renavam: ... | Motor: ... | Cinza | Gasolina | Obs."
function parseDescription(description) {
  const parts = description.split("|").map(part => part.trim());
  const [plate = "", plateState = ""] = (parts[1] ?? "").split("/").map(part => part.trim());
  const unlabeled = parts.slice(3).filter(part => !/^(chassi|renavam|motor)\s*:/i.test(part));
  return {
    placa: plate.toUpperCase(),
    ufPlaca: plateState.toUpperCase(),
    ...parseYears(parts[2]),
    chassi: labeledValue(parts, "Chassi"),
    renavam: labeledValue(parts, "Renavam"),
    motor: labeledValue(parts, "Motor"),
    cor: unlabeled[0] ? titleCase(unlabeled[0]) : "Não informada",
    combustivel: normalizeFuel(unlabeled[1]),
  };
}

function categoryFromUrl(url) {
  const slug = /\/oferta\/leilao\/[^/]+\/([^/]+)\//.exec(url)?.[1] ?? "";
  return CATEGORY_LABELS[slug] ?? (slug ? titleCase(slug.replace(/s$/, "")) : "Outros");
}

function feeRules(taxes) {
  let commission = 0;
  let fixed = 0;
  for (const tax of Array.isArray(taxes) ? taxes : []) {
    const value = Number(tax.imposto?.valor);
    if (!Number.isFinite(value)) continue;
    if (tax.imposto.tipo === 1) commission += value;
    else fixed += value;
  }
  return { comissaoPercentual: commission, taxasFixas: fixed };
}

function createVehicle(lot, { url, photos = [] }) {
  const description = (lot.descricao ?? "").trim();
  const title = (lot.titulo ?? description.split("|")[0] ?? "").trim();
  const { marca, versao, importado } = splitTitle(title);
  const bids = Array.isArray(lot.lances) ? lot.lances : [];
  const totalBids = Number(lot.totalLances) || bids.length;
  const initial = money(lot.valorInicial) ?? money(lot.valorMinimo);
  const current = totalBids > 0 ? money(lot.valorAtual) : null;
  const increment = money(lot.valorIncremento) ?? 0;
  const value = current ?? initial;
  const fees = feeRules(lot.taxas);
  const observation = (lot.observacao ?? "").replace(/\s+/g, " ").trim();
  return {
    id: lot.id,
    lote: Number(lot.numero),
    url,
    tipo: categoryFromUrl(url),
    titulo: title,
    marca,
    modelo: modelFamily(versao),
    versao: versao || title,
    importado,
    ...parseDescription(description),
    observacao: observation,
    ressalvas: NOTES.filter(([, pattern]) => pattern.test(observation)).map(([label]) => label),
    descricao: description.replace(/\s+/g, " "),
    avaliacao: money(lot.valorAvaliacao),
    lanceInicial: initial,
    lanceAtual: current,
    incremento: increment,
    valor: value,
    proximoLance: current !== null ? Math.round((current + increment) * 100) / 100 : initial,
    ...fees,
    custoEstimado: value === null ? null : Math.round((value * (1 + fees.comissaoPercentual / 100) + fees.taxasFixas) * 100) / 100,
    totalLances: totalBids,
    // Somente dados públicos do histórico; o nome completo do licitante não é guardado.
    lances: bids.map(bid => ({
      apelido: bid.apelido ?? "",
      cidade: bid.cidade ?? "",
      uf: bid.uf ?? "",
      valor: money(bid.valor),
      data: bid.data?.date?.slice(0, 19) ?? null,
    })),
    fotos: photos,
  };
}

function summarizeAuction(auction, auctionId) {
  return {
    id: Number(auction?.id ?? auctionId),
    titulo: auction?.titulo ?? `Leilão ${auctionId}`,
    situacao: auction?.statusString ?? "",
    data: auction?.dataProximoLeilao?.date?.slice(0, 16) ?? null,
    totalLotes: auction?.totalLotes ?? null,
    leiloeira: auction?.leiloeiro ?? "",
    url: `https://www.sevidanesleiloeira.com.br/leiloes/${auctionId}`,
  };
}

module.exports = { createVehicle, summarizeAuction, splitTitle, modelFamily, parseDescription };
