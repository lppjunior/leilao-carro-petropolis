const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { build } = require("esbuild");

const WEB_ROOT = path.join(__dirname, "..", "src", "web");

// jsdom não executa módulos ES; o código do navegador é empacotado em um único script.
let bundle;
async function bundleApp() {
  bundle ??= build({
    entryPoints: [path.join(WEB_ROOT, "js", "main.js")],
    bundle: true, format: "iife", write: false, logLevel: "silent",
  }).then(result => result.outputFiles[0].text);
  return bundle;
}

function vehicle(lote, overrides = {}) {
  const base = {
    id: lote, lote, url: `https://www.sevidanesleiloeira.com.br/oferta/leilao/veiculos/motos/${lote}/id-${lote}/lote`,
    tipo: "Moto", titulo: "Honda/Cg 160 Fan", marca: "Honda", modelo: "CG", versao: "Cg 160 Fan", importado: false,
    placa: `ABC${lote}`, ufPlaca: "RJ", anoFabricacao: 2015, anoModelo: 2015, chassi: `CH${lote}`, renavam: "1", motor: "M",
    cor: "Preta", combustivel: "Gasolina", observacao: "Veículo Conservado.", ressalvas: [], descricao: "",
    avaliacao: 1000, lanceInicial: 1000, lanceAtual: null, incremento: 100, valor: 1000, proximoLance: 1000,
    comissaoPercentual: 5, taxasFixas: 695, custoEstimado: 1745, totalLances: 0, lances: [],
    fotos: [`https://static.suporteleiloes.com.br/x/bens/${lote}/arquivos/a.jpg`, `https://static.suporteleiloes.com.br/x/bens/${lote}/arquivos/b.jpg`],
  };
  return { ...base, ...overrides };
}

const DATA = {
  leilao: { id: 172, titulo: "Leilão Teste", situacao: "Aberto para lances", data: "2026-12-07 09:30", url: "https://www.sevidanesleiloeira.com.br/leiloes/172" },
  coletadoEm: "2026-11-24T12:00:00.000Z",
  falhas: [],
  veiculos: [
    vehicle(1, {
      fipe: { valor: 13201, marca: "HONDA", modelo: "CG 160 FAN Flex", anoModelo: 2015, codigo: "811125-0", referencia: "novembro de 2026", confianca: 1 },
      fipeDiferenca: -92.4,
    }),
    vehicle(2, { marca: "Yamaha", modelo: "Factor", versao: "Factor Ybr125", valor: 600, cor: "Azul", anoModelo: 2010, anoFabricacao: 2010 }),
    vehicle(3, { tipo: "Carro", marca: "Volkswagen", modelo: "Gol", versao: "Gol 1.0", valor: 5000, lanceAtual: 5000, totalLances: 3,
      combustivel: "Flex", anoModelo: 2011, anoFabricacao: 2010, ressalvas: ["Sem placa no físico"],
      lances: [{ apelido: "JOKA", cidade: "Petrópolis", uf: "RJ", valor: 5000, data: "2026-11-23 20:31:08" }] }),
    vehicle(4, { tipo: "Carro", marca: "Fiat", modelo: "Palio", versao: "Palio Elx", valor: 12000, combustivel: "Flex", anoModelo: 2020, anoFabricacao: 2020 }),
    vehicle(5, { marca: "Honda", modelo: "Biz", versao: "Biz 125", valor: 300, cor: "Vermelha", url: "http://malicioso.example/x" }),
  ],
};

async function openPage(data = DATA) {
  const html = await readFile(path.join(WEB_ROOT, "index.html"), "utf8");
  const script = await bundleApp();
  const dom = new JSDOM(html, { url: "http://localhost:8001", runScripts: "outside-only" });
  const calls = [];
  dom.window.fetch = async (url, options = {}) => {
    calls.push([options.method ?? "GET", url]);
    return { ok: true, status: 200, json: async () => data };
  };
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  dom.window.eval(script);
  await new Promise(resolve => setTimeout(resolve, 0));
  return { dom, document: dom.window.document, calls };
}

const lots = document => [...document.querySelectorAll("#vehicles tbody tr td:first-child")].map(td => Number(td.textContent));

function setValue(dom, control, value) {
  if (control.type === "checkbox") control.checked = value;
  else control.value = value;
  const type = control.tagName === "SELECT" || control.type === "checkbox" ? "change" : "input";
  control.dispatchEvent(new dom.window.Event(type, { bubbles: true }));
}

function optionLabels(document, filter) {
  return [...document.querySelectorAll(`#${filter}-filter .multi-option`)]
    .map(label => `${label.querySelector("span").textContent}:${label.querySelector("small").textContent}`);
}

function toggle(document, filter, text) {
  const option = [...document.querySelectorAll(`#${filter}-filter .multi-option`)]
    .find(label => label.querySelector("span").textContent === text);
  assert.ok(option, `Opção ${text} não encontrada em ${filter}`);
  option.querySelector("input").click();
}

test("carrega o JSON, mostra status do leilão, tabela e Top 20 por menor valor", async () => {
  const { document } = await openPage();
  assert.match(document.querySelector("#status").textContent, /5 veículos/);
  assert.match(document.querySelector("#auction-info").textContent, /Leilão Teste.*07\/12\/2026 09:30/);
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
  const ranking = [...document.querySelectorAll("#ranking-cards .card-price")].map(el => el.textContent.replace(/\s/g, " "));
  assert.deepEqual(ranking, ["R$ 300,00", "R$ 600,00", "R$ 1.000,00", "R$ 5.000,00"]);
  assert.equal(document.querySelector("#ranking-toggle").hidden, false);
  assert.doesNotMatch(document.body.textContent, /Caixa|CAIXA/);
});

test("cartão mostra a FIPE riscada acima do valor e a diferença ao lado; tabela e popup também", async () => {
  const { document } = await openPage();
  document.querySelector("#grid-view").click();
  const [withFipe, withoutFipe] = document.querySelectorAll("#result-cards .vehicle-card");
  const fipe = withFipe.querySelector(".card-fipe");
  assert.equal(fipe.tagName, "S");
  assert.equal(fipe.textContent.replace(/\s/g, " "), "FIPE R$ 13.201,00");
  assert.equal(fipe.nextElementSibling.className, "card-price-row");
  assert.equal(withFipe.querySelector(".card-price-row .fipe-diff").textContent, "-92%");
  assert.equal(withoutFipe.querySelector(".card-fipe").textContent, "FIPE não encontrada");
  assert.equal(withoutFipe.querySelector(".fipe-diff"), null);

  document.querySelector("#list-view").click();
  const row = document.querySelector("#vehicles tbody tr");
  assert.equal(row.querySelector(".fipe-diff").textContent, "-92%");
  row.querySelector("td:nth-child(5)").click();
  assert.match(document.querySelector("#vehicle-fields").textContent, /HONDA CG 160 FAN Flex · 2015 · cód\. 811125-0/);

  const sort = document.querySelector("[name=sort]");
  sort.value = "maiorDescontoFipe";
  sort.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
  assert.equal(lots(document)[0], 1);
});

test("tipo → marca → modelo em cascata, com contagens", async () => {
  const { dom, document } = await openPage();
  assert.deepEqual(optionLabels(document, "tipo"), ["Moto:3", "Carro:2"]);
  toggle(document, "tipo", "Carro");
  assert.deepEqual(lots(document), [3, 4]);
  assert.deepEqual(optionLabels(document, "marca").sort(), ["Fiat:1", "Volkswagen:1"]);
  toggle(document, "marca", "Fiat");
  assert.deepEqual(optionLabels(document, "modelo"), ["Fiat Palio:1"]);
  assert.deepEqual(lots(document), [4]);
  // Trocar o tipo remove a marca que deixou de existir.
  toggle(document, "tipo", "Carro");
  toggle(document, "tipo", "Moto");
  assert.equal(document.querySelector("#marca-summary").textContent, "Todas");
  assert.deepEqual(lots(document), [1, 2, 5]);
  toggle(document, "modelo", "Honda CG");
  toggle(document, "modelo", "Honda Biz");
  assert.deepEqual(lots(document), [1, 5]);
  assert.equal(document.querySelector("#modelo-summary").textContent, "2 selecionados");
  setValue(dom, document.querySelector("[name=search]"), "biz");
  assert.deepEqual(lots(document), [5]);
});

test("ano, faixa de valor, chips rápidos, sem lances, ressalvas e ordenação", async () => {
  const { dom, document } = await openPage();
  const field = name => document.querySelector(`[name=${name}]`);
  assert.equal(field("minYear").placeholder, "2010");
  assert.equal(field("maxPrice").placeholder, "12000");
  setValue(dom, field("minYear"), "2011");
  assert.deepEqual(lots(document), [1, 3, 4, 5]);
  setValue(dom, field("minYear"), "");

  const chip = document.querySelector('[data-price-range="1000-3000"]');
  chip.click();
  assert.equal(field("minPrice").value, "1000");
  assert.equal(chip.getAttribute("aria-pressed"), "true");
  assert.deepEqual(lots(document), [1]);
  chip.click();
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);

  setValue(dom, field("minPrice"), "5000");
  setValue(dom, field("maxPrice"), "100");
  assert.match(document.querySelector("#filter-message").textContent, /mínimo não pode ser maior/);
  setValue(dom, field("minPrice"), "");
  setValue(dom, field("maxPrice"), "");

  setValue(dom, field("noBidsOnly"), true);
  assert.deepEqual(lots(document), [1, 2, 4, 5]);
  setValue(dom, field("noBidsOnly"), false);
  setValue(dom, field("cleanOnly"), true);
  assert.deepEqual(lots(document), [1, 2, 4, 5]);
  setValue(dom, field("cleanOnly"), false);
  toggle(document, "notes", "Sem placa no físico");
  assert.deepEqual(lots(document), [3]);
  document.querySelector("#notes-filter .multi-clear").click();

  setValue(dom, field("sort"), "maiorValor");
  assert.deepEqual(lots(document), [4, 3, 1, 2, 5]);
  setValue(dom, field("sort"), "maisNovo");
  // Empate no ano (lotes 1 e 5, 2015) desempata pelo menor valor.
  assert.deepEqual(lots(document), [4, 5, 1, 3, 2]);
  document.querySelector("#clear-filters").click();
  assert.equal(field("sort").value, "lote");
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
});

test("popup mostra fotos, dados, lances e só aceita links oficiais", async () => {
  const { document } = await openPage();
  const rows = document.querySelectorAll("#vehicles tbody tr");
  rows[2].querySelector("td:nth-child(5)").click();
  const dialog = document.querySelector("#vehicle-dialog");
  assert.equal(dialog.open, true);
  assert.equal(document.querySelector("#vehicle-title").textContent, "Lote 3 · Volkswagen Gol 1.0");
  assert.equal(document.querySelectorAll("#gallery-thumbs button").length, 2);
  document.querySelectorAll("#gallery-thumbs button")[1].click();
  assert.match(document.querySelector("#gallery-main img").src, /b\.jpg$/);
  assert.match(document.querySelector("#vehicle-fields").textContent, /Sem placa no físico/);
  assert.deepEqual([...document.querySelectorAll("#bids-table tbody td")].map(td => td.textContent.replace(/\s/g, " ")),
    ["JOKA", "Petrópolis/RJ", "23/11/2026 20:31", "R$ 5.000,00"]);
  assert.equal(document.querySelector("#vehicle-dialog-actions a").href, DATA.veiculos[2].url);

  const unsafe = document.querySelectorAll("#vehicles tbody tr")[4].querySelector(".action-links > :first-child");
  assert.equal(unsafe.tagName, "SPAN");
  assert.equal(unsafe.getAttribute("aria-disabled"), "true");
});

test("visualização em cartões e filtros salvos", async () => {
  const { dom, document } = await openPage();
  document.querySelector("#grid-view").click();
  assert.equal(document.querySelectorAll("#result-cards .vehicle-card").length, 5);
  assert.equal(document.querySelector("#vehicles").hidden, true);

  toggle(document, "tipo", "Carro");
  document.querySelector("#filter-name").value = "Carros";
  document.querySelector("#save-filter").click();
  document.querySelector("#clear-filters").click();
  assert.equal(document.querySelectorAll("#result-cards .vehicle-card").length, 5);
  setValue(dom, document.querySelector("#saved-filters"), "Carros");
  assert.equal(document.querySelectorAll("#result-cards .vehicle-card").length, 2);
});

test("Atualizar do site inicia a coleta e recarrega os dados ao terminar", async () => {
  const { document, calls, dom } = await openPage();
  let polls = 0;
  dom.window.fetch = async (url, options = {}) => {
    calls.push([options.method ?? "GET", url]);
    if (url === "/api/coleta" && options.method === "POST") return { ok: true, status: 202, json: async () => ({ executando: true, etapa: "lotes", feitas: 1, total: 2 }) };
    if (url === "/api/coleta") {
      polls++;
      return { ok: true, status: 200, json: async () => ({ executando: false, erro: null }) };
    }
    return { ok: true, status: 200, json: async () => ({ ...DATA, veiculos: DATA.veiculos.slice(0, 2) }) };
  };
  document.querySelector("#refresh").click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(document.querySelector("#status").textContent, /lotes 1\/2/);
  await new Promise(resolve => setTimeout(resolve, 1700));
  assert.equal(polls, 1);
  assert.deepEqual(lots(document), [1, 2]);
  assert.equal(document.querySelector("#refresh").disabled, false);
});
