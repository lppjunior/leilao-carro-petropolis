const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile, mkdtemp, rm, readdir } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { parseListing, parseLotPage } = require("../src/data/page-parsers");
const { createVehicle, splitTitle, modelFamily } = require("../src/domain/vehicle");
const { scrapeAuction } = require("../src/data/scraper");
const { saveVehicles, readVehicles, createCollector } = require("../src/data/vehicle-repository");

const fixture = name => readFile(path.join(__dirname, "fixtures", name), "utf8");

test("listagem: total de páginas e links únicos dos lotes", async () => {
  const { totalPages, lotPaths } = parseListing(await fixture("listagem.html"));
  assert.equal(totalPages, 26);
  assert.ok(lotPaths.length > 0 && lotPaths.length <= 10);
  assert.equal(new Set(lotPaths).size, lotPaths.length);
  for (const lotPath of lotPaths) assert.match(lotPath, /^\/oferta\/leilao\/veiculos\/[a-z]+\/\d+\/id-\d+\/lote$/);
});

test("página do lote: JSON embutido, fotos e normalização do veículo", async () => {
  const { lot, auction, photos } = parseLotPage(await fixture("lote.html"));
  assert.equal(auction.id, 172);
  assert.equal(photos.length, 3);
  const url = "https://www.sevidanesleiloeira.com.br/oferta/leilao/veiculos/motos/2418/id-3990/lote";
  const vehicle = createVehicle(lot, { url, photos });
  assert.equal(vehicle.lote, 14);
  assert.equal(vehicle.tipo, "Moto");
  assert.equal(vehicle.marca, "Honda");
  assert.equal(vehicle.modelo, "Biz");
  assert.equal(vehicle.versao, "Biz 125 Ks");
  assert.deepEqual([vehicle.anoFabricacao, vehicle.anoModelo], [2009, 2009]);
  assert.equal(vehicle.placa, "KXZ3D45");
  assert.equal(vehicle.chassi, "9C2JC42109R101812");
  assert.equal(vehicle.cor, "Cinza");
  assert.equal(vehicle.lanceInicial, 500);
  assert.equal(vehicle.lanceAtual, 1600);
  assert.equal(vehicle.valor, 1600);
  assert.equal(vehicle.proximoLance, 1700);
  assert.equal(vehicle.custoEstimado, 1600 * 1.05 + 695);
  assert.equal(vehicle.totalLances, 6);
  // O histórico guarda apenas apelido, cidade, valor e data; nunca o nome completo.
  assert.deepEqual(Object.keys(vehicle.lances[0]).sort(), ["apelido", "cidade", "data", "uf", "valor"]);
});

test("marca e modelo: prefixos de importação, montadoras e apelidos", () => {
  assert.deepEqual(splitTitle("I/Ford Focus Ghia 2.0Lha"), { marca: "Ford", versao: "Focus Ghia 2.0Lha", importado: true });
  assert.deepEqual(splitTitle("Jta/Suzuki En125 Yes"), { marca: "Suzuki", versao: "En125 Yes", importado: false });
  assert.equal(splitTitle("Vw/Gol 1.0").marca, "Volkswagen");
  assert.equal(splitTitle("Chev/Onix Plus").marca, "Chevrolet");
  assert.equal(splitTitle("I/Gm Classic Life").marca, "Chevrolet");
  assert.equal(splitTitle("M.Benz/A 160").marca, "Mercedes-Benz");
  assert.equal(modelFamily("Cg150 Titan Mix Ex"), "CG");
  assert.equal(modelFamily("Cg 160 Fan"), "CG");
  assert.equal(modelFamily("206 Soleil 16"), "206");
  assert.equal(modelFamily("Pcx 150"), "PCX");
  assert.equal(modelFamily("Palio Elx Flex"), "Palio");
});

test("lote sem lances usa o lance inicial como valor e registra ressalvas", () => {
  const vehicle = createVehicle({
    id: 1, numero: 2, titulo: "Vw/Fox 1.0",
    descricao: "Vw/Fox 1.0 | / | 2009/2010 | Chassi: X | Renavam: 1 | Motor: M | Preta | Alco/Gasol | Obs.",
    observacao: "Veículo Conservado. Veículo sem placa no físico. Veículo de outro estado.",
    valorInicial: 3000, valorAtual: "3000.00", valorIncremento: 100, totalLances: 0, lances: [], taxas: [],
  }, { url: "https://www.sevidanesleiloeira.com.br/oferta/leilao/veiculos/carros/1/id-2/lote" });
  assert.equal(vehicle.tipo, "Carro");
  assert.equal(vehicle.lanceAtual, null);
  assert.equal(vehicle.valor, 3000);
  assert.equal(vehicle.proximoLance, 3000);
  assert.equal(vehicle.placa, "");
  assert.equal(vehicle.combustivel, "Flex");
  assert.deepEqual(vehicle.ressalvas, ["Sem placa no físico", "Outro estado"]);
});

test("coleta percorre todas as páginas e relata lotes com falha sem abortar", async () => {
  const lotHtml = await fixture("lote.html");
  const listing = (page, total, paths) => `Página ${page} de ${total} ${paths.map(p => `<a href="${p}">x</a>`).join("")}`;
  const pages = {
    "/leiloes/9?page=1": listing(1, 2, ["/oferta/leilao/veiculos/motos/1/id-1/lote", "/oferta/leilao/veiculos/motos/2/id-2/lote"]),
    "/leiloes/9?page=2": listing(2, 2, ["/oferta/leilao/veiculos/motos/3/id-3/lote"]),
    "/oferta/leilao/veiculos/motos/1/id-1/lote": lotHtml,
    "/oferta/leilao/veiculos/motos/2/id-2/lote": "<html>sem dados</html>",
    "/oferta/leilao/veiculos/motos/3/id-3/lote": lotHtml,
  };
  const requested = [];
  const steps = [];
  const data = await scrapeAuction({
    auctionId: "9",
    fetchHtml: async url => { requested.push(url); return pages[url]; },
    onProgress: step => steps.push({ ...step }),
  });
  assert.equal(data.paginas, 2);
  assert.equal(data.veiculos.length, 2);
  assert.equal(data.falhas.length, 1);
  assert.match(data.falhas[0].url, /id-2/);
  assert.equal(data.leilao.id, 172);
  assert.ok(requested.includes("/leiloes/9?page=2"));
  assert.deepEqual(steps.at(-1), { etapa: "lotes", feitas: 3, total: 3 });
});

test("gravação substitui o JSON de forma atômica e coletas simultâneas são compartilhadas", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "veiculos-"));
  try {
    const file = path.join(dir, "veiculos.json");
    assert.equal(await readVehicles(file), null);
    await saveVehicles({ veiculos: [{ lote: 1 }] }, file);
    await saveVehicles({ veiculos: [{ lote: 2 }] }, file);
    assert.deepEqual((await readVehicles(file)).veiculos, [{ lote: 2 }]);
    assert.deepEqual(await readdir(dir), ["veiculos.json"]);
    await assert.rejects(saveVehicles({ outro: true }, file), /inválido/);

    let runs = 0;
    const collector = createCollector({
      scrape: async ({ onProgress }) => { runs++; onProgress({ etapa: "lotes", feitas: 1, total: 1 }); return { coletadoEm: "agora", veiculos: [] }; },
      save: async () => {},
    });
    const [first, second] = [collector.start(), collector.start()];
    assert.equal(first, second);
    await first;
    assert.equal(runs, 1);
    assert.deepEqual(collector.status(), { executando: false, etapa: "lotes", feitas: 1, total: 1, erro: null, concluidaEm: "agora" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
