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

test("listagem: número de cada lote lido do próprio bloco do lote", async () => {
  const { lotNumbers } = parseListing(await fixture("listagem.html"));
  assert.equal(lotNumbers["/oferta/leilao/veiculos/motos/2662/id-4237/lote"], 605);
  assert.equal(lotNumbers["/oferta/leilao/veiculos/carros/2672/id-4243/lote"], 627);
  // Bloco sem número não herda o número do lote seguinte.
  const html = '<div id="lote1"><a href="/oferta/leilao/veiculos/motos/1/id-1/lote"></a></div>' +
    '<div id="lote2"><a href="/oferta/leilao/veiculos/motos/2/id-2/lote"></a><div class="lote-numero">7</div></div>';
  assert.deepEqual(parseListing(html).lotNumbers, { "/oferta/leilao/veiculos/motos/2/id-2/lote": 7 });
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

test("coleta a partir de um lote não abre nem grava os lotes anteriores", async () => {
  const lotHtml = await fixture("lote.html"); // lote nº 14
  const block = (id, number) => `<div id="lote${id}"><a href="/oferta/leilao/veiculos/motos/${id}/id-${id}/lote">x</a>` +
    (number ? `<div class="lote-numero">${number}</div>` : "") + "</div>";
  const pages = {
    "/leiloes/9?page=1": `Página 1 de 1 ${block(1, 5)}${block(2, 14)}${block(3)}${block(4, 13)}`,
    "/oferta/leilao/veiculos/motos/2/id-2/lote": lotHtml,
    "/oferta/leilao/veiculos/motos/3/id-3/lote": lotHtml.replace(/"numero"\s*:\s*"?14"?/, '"numero":"12"'),
  };
  const requested = [];
  const data = await scrapeAuction({ auctionId: "9", fromLot: 14, fetchHtml: async url => { requested.push(url); return pages[url]; } });
  // Lotes 5 e 13 nem são abertos; o lote sem número na listagem é aberto e descartado por ser o 12.
  assert.deepEqual(requested.filter(url => url.endsWith("/lote")).sort(),
    ["/oferta/leilao/veiculos/motos/2/id-2/lote", "/oferta/leilao/veiculos/motos/3/id-3/lote"]);
  assert.deepEqual(data.veiculos.map(vehicle => vehicle.lote), [14]);
  assert.equal(data.aPartirDoLote, 14);
  await assert.rejects(scrapeAuction({ auctionId: "9", fromLot: 99, fetchHtml: async url => pages[url] }), /a partir do lote 99/);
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
    let receivedFromLot;
    const collector = createCollector({
      scrape: async ({ onProgress, fromLot }) => { runs++; receivedFromLot = fromLot; onProgress({ etapa: "lotes", feitas: 1, total: 1 }); return { coletadoEm: "agora", veiculos: [] }; },
      save: async () => {},
    });
    const [first, second] = [collector.start({ fromLot: 100 }), collector.start()];
    assert.equal(first, second);
    await first;
    assert.equal(runs, 1);
    assert.equal(receivedFromLot, 100);
    assert.deepEqual(collector.status(), { executando: false, etapa: "lotes", feitas: 1, total: 1, erro: null, concluidaEm: "agora" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
