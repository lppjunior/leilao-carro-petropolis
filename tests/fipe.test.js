const test = require("node:test");
const assert = require("node:assert/strict");
const { findBrand, rankModels, fuelCodes, parsePrice, tokenize } = require("../src/domain/fipe-matcher");
const { enrichWithFipe, percentDifference } = require("../src/data/fipe-enricher");
const { createFipeClient, FipeLimitError } = require("../src/data/fipe-client");

const models = names => names.map((name, index) => ({ code: String(index + 1), name }));
const best = (version, names) => rankModels(version, models(names))[0]?.model.name ?? null;

test("tokens separam letras de números e unem decimais", () => {
  assert.deepEqual(tokenize("Cg150 Titan-Ks"), ["cg", "150", "titan", "ks"]);
  assert.deepEqual(tokenize("Corolla Xei18Vvt"), ["corolla", "xei", "18", "vvt"]);
  assert.deepEqual(tokenize("Focus 2.0 16V"), ["focus", "20", "16", "v"]);
});

test("marcas do leilão encontram o nome usado pela FIPE", () => {
  const brands = models(["VW - VolksWagen", "GM - Chevrolet", "Citroën", "HONDA", "Caoa Chery/Chery", "Kia Motors"]);
  assert.equal(findBrand(brands, "Volkswagen").name, "VW - VolksWagen");
  assert.equal(findBrand(brands, "Chevrolet").name, "GM - Chevrolet");
  assert.equal(findBrand(brands, "Citroen").name, "Citroën");
  assert.equal(findBrand(brands, "Honda").name, "HONDA");
  assert.equal(findBrand(brands, "Chery").name, "Caoa Chery/Chery");
  assert.equal(findBrand(brands, "Kia").name, "Kia Motors");
  assert.equal(findBrand(brands, "Ferrari"), null);
});

test("casamento de modelos escolhe a versão certa e rejeita parecidos", () => {
  const cg = ["CG 150 TITAN-ES MIX", "CG 150 TITAN-EX MIX/FLEX", "CG 160 START", "CG 160 TITAN S", "CG 160 FAN Flex"];
  assert.equal(best("Cg150 Titan Mix Ex", cg), "CG 150 TITAN-EX MIX/FLEX");
  assert.equal(best("Cg 160 Titan S", cg), "CG 160 TITAN S");
  // Família igual mas versão diferente não basta.
  assert.equal(best("Cg 160 Titan S", ["CG 160 START"]), null);
  // A família inteira precisa aparecer: J5 não é J2, CB 300F não é CB 500F.
  assert.equal(best("J5", ["J2 1.4 16V 5p Mec."]), null);
  assert.equal(best("Cb300F Twister Cbs", ["CB 500F", "CB 300F Twister Flex"]), "CB 300F Twister Flex");
  // Opcionais como ABS não contam; carroceria não citada perde o desempate.
  assert.equal(best("Crosser Z Abs", ["XTZ 150 CROSSER S FLEX", "XTZ 150 CROSSER Z FLEX"]), "XTZ 150 CROSSER Z FLEX");
  assert.equal(best("Palio Elx", ["Palio Weekend ELX 1.4 Flex", "Palio ELX 1.4 Flex 4p"]), "Palio ELX 1.4 Flex 4p");
});

test("combustível, preço e diferença percentual", () => {
  assert.deepEqual(fuelCodes("Flex"), [5, 1]);
  assert.deepEqual(fuelCodes("Flex/GNV"), [5, 1]);
  assert.deepEqual(fuelCodes("Gasolina"), [1, 5]);
  assert.deepEqual(fuelCodes("Diesel"), [3]);
  assert.equal(parsePrice("R$ 8.441,00"), 8441);
  assert.equal(parsePrice("R$ 125.300,50"), 125300.5);
  assert.equal(parsePrice(undefined), null);
  assert.equal(percentDifference(1600, 8441), -81);
  assert.equal(percentDifference(1600, null), null);
});

function fakeClient(responses) {
  const calls = [];
  return {
    calls,
    async get(path) {
      calls.push(path);
      const response = responses[path];
      if (response instanceof Error) throw response;
      return response ?? null;
    },
    async save() {},
  };
}

test("enriquecimento tenta flex e gasolina e grava FIPE e diferença", async () => {
  const client = fakeClient({
    "/motorcycles/brands": [{ code: "80", name: "HONDA" }],
    "/motorcycles/brands/80/years/2018-5/models": [{ code: "8071", name: "CG 160 FAN Flex" }],
    "/motorcycles/brands/80/models/8071/years/2018-5": {
      price: "R$ 13.201,00", brand: "HONDA", model: "CG 160 FAN Flex", modelYear: 2018,
      fuel: "Flex", codeFipe: "811125-0", referenceMonth: "novembro de 2026",
    },
  });
  const data = { veiculos: [
    { lote: 1, tipo: "Moto", marca: "Honda", versao: "Cg 160 Fan", anoModelo: 2018, combustivel: "Gasolina", valor: 1320.1 },
    { lote: 2, tipo: "Moto", marca: "Marca Inexistente", versao: "X", anoModelo: 2018, combustivel: "Gasolina", valor: 100 },
  ] };
  const progress = [];
  await enrichWithFipe(data, { client, onProgress: step => progress.push(step.feitas) });
  const [found, missing] = data.veiculos;
  assert.equal(found.fipe.valor, 13201);
  assert.equal(found.fipe.codigo, "811125-0");
  assert.equal(found.fipeDiferenca, -90);
  // Gasolina (1) foi consultada antes do flex (5), que tinha o modelo.
  assert.ok(client.calls.includes("/motorcycles/brands/80/years/2018-1/models"));
  assert.equal(missing.fipe, null);
  assert.equal(missing.fipeDiferenca, null);
  assert.deepEqual(progress, [1, 2]);
  assert.deepEqual({ ...data.fipe, consultadoEm: null },
    { consultadoEm: null, referencia: "novembro de 2026", encontrados: 1, total: 2, erro: null });
});

test("limite da API interrompe a consulta e mantém os veículos restantes sem FIPE", async () => {
  const client = fakeClient({ "/cars/brands": new FipeLimitError("Limite diário") });
  const data = { veiculos: [
    { lote: 1, tipo: "Carro", marca: "Fiat", versao: "Palio", anoModelo: 2010, combustivel: "Flex", valor: 1 },
    { lote: 2, tipo: "Carro", marca: "Fiat", versao: "Uno", anoModelo: 2010, combustivel: "Flex", valor: 1 },
  ] };
  await enrichWithFipe(data, { client });
  assert.equal(client.calls.length, 1);
  assert.deepEqual(data.veiculos.map(vehicle => vehicle.fipe), [null, null]);
  assert.equal(data.fipe.erro, "Limite diário");
});

test("cliente guarda respostas, aguarda limite de rajada e reconhece o limite diário", async () => {
  const responses = [
    { status: 429, headers: new Map([["x-ratelimit-remaining", "10"], ["retry-after", "0"]]) },
    { status: 200, ok: true, headers: new Map(), json: async () => [{ code: "1" }] },
    { status: 404, headers: new Map() },
    { status: 429, headers: new Map([["x-ratelimit-remaining", "0"]]) },
  ];
  const fetchImpl = async () => responses.shift();
  const client = createFipeClient({ cacheFile: null, delayMs: 0, fetchImpl });
  assert.deepEqual(await client.get("/a"), [{ code: "1" }]);
  assert.deepEqual(await client.get("/a"), [{ code: "1" }]);
  assert.equal(await client.get("/b"), null);
  await assert.rejects(client.get("/c"), FipeLimitError);
  assert.equal(client.requests, 4);
});
