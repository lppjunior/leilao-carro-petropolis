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

async function openPage(data = DATA, { storage = {}, session = {}, staticSite = false, url = "http://localhost:8001/" } = {}) {
  let html = await readFile(path.join(WEB_ROOT, "index.html"), "utf8");
  if (staticSite) html = html.replace("</head>", '<meta name="app-mode" content="static"></head>');
  const script = await bundleApp();
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  const calls = [];
  dom.window.fetch = async (url, options = {}) => {
    calls.push([options.method ?? "GET", url]);
    return { ok: true, status: 200, json: async () => data };
  };
  for (const [key, value] of Object.entries(storage)) dom.window.localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(session)) dom.window.sessionStorage.setItem(key, value);
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new dom.window.Event("close"));
  };
  dom.window.eval(script);
  await new Promise(resolve => setTimeout(resolve, 0));
  return { dom, document: dom.window.document, calls };
}

const lots = document => [...document.querySelectorAll("#vehicles tbody tr td:first-child")].map(td => Number(td.textContent));

function setValue(dom, control, value) {
  const checkable = control.type === "checkbox" || control.type === "radio";
  if (checkable) control.checked = value;
  else control.value = value;
  const type = control.tagName === "SELECT" || checkable ? "change" : "input";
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
  // Top 20 pelo menor lance: lotes 5 (R$ 300), 2 (R$ 600), 1 (R$ 1.000) e 3 (R$ 5.000).
  const ranking = [...document.querySelectorAll("#ranking-cards .lot-badge")].map(el => el.textContent);
  assert.deepEqual(ranking, ["Lote 5", "Lote 2", "Lote 1", "Lote 3"]);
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
  // No cartão, a % é a diferença real: custo estimado (R$ 1.745) em relação à FIPE (R$ 13.201).
  assert.equal(withFipe.querySelector(".card-price-row .fipe-diff").textContent, "-87%");
  assert.equal(withoutFipe.querySelector(".card-fipe").textContent, "FIPE não encontrada");
  assert.equal(withoutFipe.querySelector(".fipe-diff"), null);

  document.querySelector("#list-view").click();
  const row = document.querySelector("#vehicles tbody tr");
  assert.equal(row.querySelector(".fipe-diff").textContent, "-92%");
  row.querySelector("td:nth-child(5)").click();
  assert.match(document.querySelector("#vehicle-fields").textContent, /HONDA CG 160 FAN Flex · 2015 · cód\. 811125-0/);
  // Os dados da FIPE no popup ficam destacados em vermelho.
  assert.deepEqual([...document.querySelectorAll("#vehicle-fields .fipe-text")].map(dd => dd.previousElementSibling.textContent),
    ["Valor FIPE", "Modelo na FIPE", "Diferença real para a FIPE"]);

  const sort = document.querySelector("[name=sort]");
  sort.value = "maiorDescontoFipe";
  sort.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
  assert.equal(lots(document)[0], 1);
});

test("diferença real para a FIPE soma a lista de compras no cartão e no popup; tabela segue o lance", async () => {
  const storage = { [INSPECTIONS_KEY]: JSON.stringify({ 1: { checks: {}, purchases: [{ item: "Pneu", cost: 500 }], notes: "" } }) };
  const { dom, document } = await openPage(DATA, { storage });
  // Tabela: lance inicial R$ 1.000 (sem lances) em relação à FIPE.
  assert.equal(rowOf(document, 1).querySelector(".fipe-diff").textContent, "-92%");
  rowOf(document, 1).querySelector("td:nth-child(5)").click();
  const field = label => [...document.querySelectorAll("#vehicle-fields dt")].find(dt => dt.textContent === label).nextElementSibling;
  assert.match(field("Valor FIPE").textContent, /-92% em relação ao lance inicial \(sem lances\)/);
  assert.equal(field("Custo estimado").nextElementSibling.textContent, "Lista de compras");
  assert.equal(field("Lista de compras").textContent.replace(/\s/g, " "), "R$ 500,00 (1 item)");
  const real = field("Diferença real para a FIPE");
  assert.equal(real.className, "fipe-text");
  assert.equal(real.textContent.replace(/\s/g, " "), "-83% (custo estimado + lista de compras = R$ 2.245,00)");

  // Mudar a lista de compras no popup atualiza a diferença real e o cartão.
  setValue(dom, document.querySelector("#purchase-list input[type=number]"), "2000");
  assert.match(field("Diferença real para a FIPE").textContent, /^-72% /);
  document.querySelector("#vehicle-dialog").close();
  document.querySelector("#grid-view").click();
  assert.equal(document.querySelector("#result-cards .vehicle-card .fipe-diff").textContent, "-72%");
});

test("cartão destaca o custo total; desconto mínimo configurável deixa a % em laranja e fica guardado", async () => {
  const storage = { [INSPECTIONS_KEY]: JSON.stringify({ 1: { checks: {}, purchases: [{ item: "Pneu", cost: 500 }], notes: "" } }) };
  const { dom, document } = await openPage(DATA, { storage });
  document.querySelector("#grid-view").click();
  const card = () => [...document.querySelectorAll("#result-cards .vehicle-card")]
    .find(item => item.querySelector(".lot-badge").textContent === "Lote 1");
  // Custo estimado R$ 1.745 + compras R$ 500; o lance vai para a linha de baixo.
  assert.equal(card().querySelector(".card-price").textContent.replace(/\s/g, " "), "R$ 2.245,00");
  assert.equal(card().querySelector(".card-hint").textContent.replace(/\s/g, " "), "Lance inicial R$ 1.000,00 · avaliação R$ 1.000,00");
  const percent = () => card().querySelector(".fipe-diff");
  assert.equal(percent().textContent, "-83%");
  assert.equal(percent().classList.contains("is-below-min"), false);

  const input = document.querySelector("#min-discount");
  setValue(dom, input, "85");
  assert.equal(percent().classList.contains("is-below-min"), true);
  // O cartão inteiro fica em destaque (fundo laranja claro e custo total em laranja).
  assert.equal(card().classList.contains("is-below-min"), true);
  assert.ok(document.querySelector(".header-actions #min-discount"), "campo no topo, antes de Exportar");
  assert.equal(document.querySelector("#min-discount").closest("label").nextElementSibling.id, "export-data");
  assert.equal(dom.window.localStorage.getItem("leilao-veiculos-desconto-minimo"), "85");
  card().click();
  const real = [...document.querySelectorAll("#vehicle-fields dt")].find(dt => dt.textContent === "Diferença real para a FIPE").nextElementSibling;
  assert.equal(real.querySelector(".fipe-percent").textContent, "-83%");
  assert.equal(real.querySelector(".fipe-percent").classList.contains("is-below-min"), true);
  assert.equal(document.querySelector("#vehicle-dialog").classList.contains("is-below-min"), true);
  document.querySelector("#vehicle-dialog").close();

  setValue(dom, input, "80");
  assert.equal(percent().classList.contains("is-below-min"), false);
  assert.equal(card().classList.contains("is-below-min"), false);
  card().click();
  assert.equal(document.querySelector("#vehicle-dialog").classList.contains("is-below-min"), false);
  document.querySelector("#vehicle-dialog").close();
  setValue(dom, input, "");
  assert.equal(dom.window.localStorage.getItem("leilao-veiculos-desconto-minimo"), null);

  const reopened = await openPage(DATA, { storage: { "leilao-veiculos-desconto-minimo": "90" } });
  assert.equal(reopened.document.querySelector("#min-discount").value, "90");
  reopened.document.querySelector("#grid-view").click();
  assert.equal(reopened.document.querySelector("#result-cards .fipe-diff").classList.contains("is-below-min"), true);
});

test("cartão de veículo com vistoria ganha o selo VERIFICADO; adicionar dado no popup marca na hora", async () => {
  const storage = { [INSPECTIONS_KEY]: JSON.stringify({ 3: { checks: {}, purchases: [], notes: "Visto no pátio" } }) };
  const { dom, document } = await openPage(DATA, { storage });
  document.querySelector("#grid-view").click();
  const verified = () => [...document.querySelectorAll("#result-cards .vehicle-card")]
    .filter(card => card.querySelector(".card-photo .verified-badge"))
    .map(card => card.querySelector(".lot-badge").textContent);
  assert.deepEqual(verified(), ["Lote 3"]);
  assert.equal(document.querySelector("#result-cards .verified-badge").textContent, "VERIFICADO");

  const card4 = [...document.querySelectorAll("#result-cards .vehicle-card")].find(card => card.querySelector(".lot-badge").textContent === "Lote 4");
  card4.click();
  setValue(dom, document.querySelector("#inspection-notes"), "Pneus bons");
  assert.deepEqual(verified(), ["Lote 3", "Lote 4"]);
});

test("setas do popup e do teclado navegam só pelos veículos do resultado filtrado", async () => {
  const { dom, document } = await openPage();
  const title = () => document.querySelector("#vehicle-title").textContent;
  const previous = document.querySelector("#previous-vehicle");
  const next = document.querySelector("#next-vehicle");
  const position = document.querySelector("#vehicle-position");
  // Somente carros: lotes 3 e 4.
  setValue(dom, document.querySelector("#tipo-filter input[value=Carro]"), true);
  assert.deepEqual(lots(document), [3, 4]);

  rowOf(document, 3).querySelector("td:nth-child(5)").click();
  assert.equal(position.textContent, "1 de 2");
  assert.equal(previous.disabled, true);
  assert.equal(next.disabled, false);

  next.click();
  assert.match(title(), /^Lote 4 /);
  assert.equal(dom.window.location.hash, "#veiculo-4");
  assert.equal(position.textContent, "2 de 2");
  assert.equal(next.disabled, true);

  const key = (target, value) => target.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: value, bubbles: true }));
  const dialog = document.querySelector("#vehicle-dialog");
  key(dialog, "ArrowLeft");
  assert.match(title(), /^Lote 3 /);
  key(dialog, "ArrowLeft");
  assert.match(title(), /^Lote 3 /);
  // Digitando na vistoria, as setas movem o cursor em vez de trocar de veículo.
  key(document.querySelector("#inspection-notes"), "ArrowRight");
  assert.match(title(), /^Lote 3 /);
  key(dialog, "ArrowRight");
  assert.match(title(), /^Lote 4 /);

  // Descartar o veículo aberto o tira do resultado; a seta para a esquerda continua de onde estava.
  document.querySelector("#vehicle-dialog-actions .discard-button").click();
  assert.equal(position.textContent, "");
  assert.equal(next.disabled, true);
  previous.click();
  assert.match(title(), /^Lote 3 /);
  assert.equal(position.textContent, "1 de 1");

  // Voltar do navegador fecha o popup mesmo depois de navegar.
  dom.window.history.back();
  await until(() => !dialog.open);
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

test("busca livre com \"Lote N\" traz o lote exato; faixas e demais palavras também valem", async () => {
  const { dom, document } = await openPage({
    ...DATA,
    veiculos: [...DATA.veiculos, vehicle(12, { placa: "XYZ0001", chassi: "CHX1" }), vehicle(78, { placa: "XYZ0002", chassi: "CHX2" })],
  });
  const search = document.querySelector("[name=search]");
  // Só o número casa por trecho ("1" aparece no lote 12); com "Lote" o número é exato.
  setValue(dom, search, "Lote 78");
  assert.deepEqual(lots(document), [78]);
  setValue(dom, search, "lote nº 1");
  assert.deepEqual(lots(document), [1]);
  setValue(dom, search, "lote 2-5 biz");
  assert.deepEqual(lots(document), [5]);
  // "Lote" sozinho, enquanto se digita, não esvazia o resultado.
  setValue(dom, search, "Lote");
  assert.equal(lots(document).length, 7);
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

  setValue(dom, field("sort"), "loteDesc");
  assert.deepEqual(lots(document), [5, 4, 3, 2, 1]);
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
  // A foto principal é um link para o arquivo original, em nova aba.
  const photoLink = document.querySelector("#gallery-main a");
  assert.match(photoLink.href, /b\.jpg$/);
  assert.equal(photoLink.target, "_blank");
  assert.equal(photoLink.rel, "noopener noreferrer");
  assert.match(document.querySelector("#vehicle-fields").textContent, /Sem placa no físico/);
  assert.deepEqual([...document.querySelectorAll("#bids-table tbody td")].map(td => td.textContent.replace(/\s/g, " ")),
    ["JOKA", "Petrópolis/RJ", "23/11/2026 20:31", "R$ 5.000,00"]);
  // O histórico de lances vem antes da vistoria.
  const sections = [...dialog.querySelectorAll("section")].map(section => section.className);
  assert.deepEqual(sections, ["bids", "inspection"]);
  assert.equal(document.querySelector("#vehicle-dialog-actions a").href, DATA.veiculos[2].url);

  const unsafe = document.querySelectorAll("#vehicles tbody tr")[4].querySelector('.action-links [aria-label*="site da leiloeira"]');
  assert.equal(unsafe.tagName, "SPAN");
  assert.equal(unsafe.getAttribute("aria-disabled"), "true");
});

// Navegar no histórico do jsdom é assíncrono: espera a condição valer (até 2 s).
async function until(condition) {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(condition());
}

test("cada veículo aberto tem um link próprio; fechar ou voltar tira o link", async () => {
  const { dom, document } = await openPage();
  const dialog = document.querySelector("#vehicle-dialog");
  rowOf(document, 3).querySelector("td:nth-child(5)").click();
  assert.equal(dialog.open, true);
  assert.equal(dom.window.location.hash, "#veiculo-3");

  dialog.close();
  await until(() => dom.window.location.hash === "");

  rowOf(document, 4).querySelector("td:nth-child(5)").click();
  assert.equal(dom.window.location.hash, "#veiculo-4");
  dom.window.history.back();
  await until(() => !dialog.open);
  assert.equal(dom.window.location.hash, "");
});

test("abrir o link de um veículo mostra os detalhes direto; link de veículo inexistente avisa", async () => {
  const { dom, document } = await openPage(DATA, { url: "http://localhost:8001/#veiculo-4" });
  const dialog = document.querySelector("#vehicle-dialog");
  assert.equal(dialog.open, true);
  assert.equal(document.querySelector("#vehicle-title").textContent, "Lote 4 · Fiat Palio Elx");
  dialog.close();
  assert.equal(dom.window.location.hash, "");

  const missing = await openPage(DATA, { url: "http://localhost:8001/#veiculo-999" });
  assert.equal(missing.document.querySelector("#vehicle-dialog").open, false);
  assert.equal(missing.dom.window.location.hash, "");
  assert.match(missing.document.body.textContent, /O veículo do link não está na coleta atual/);
});

test("visualização em cartões e ausência de filtros salvos", async () => {
  const { document } = await openPage();
  document.querySelector("#grid-view").click();
  assert.equal(document.querySelectorAll("#result-cards .vehicle-card").length, 5);
  assert.equal(document.querySelector("#vehicles").hidden, true);
  for (const id of ["#filter-name", "#save-filter", "#saved-filters"]) assert.equal(document.querySelector(id), null);
});

const WISHLIST_KEY = "leilao-veiculos-lista-desejos";
const wishButton = element => element.querySelector(".wish-button");

test("lista de desejos: adicionar, filtrar, remover e guardar no navegador", async () => {
  const { dom, document } = await openPage();
  const onlyWished = document.querySelector("[name=list][value=wishlist]");
  assert.equal(document.querySelector("#wishlist-count").textContent, "(0)");

  const row = () => [...document.querySelectorAll("#vehicles tbody tr")].find(tr => tr.firstChild.textContent === "3");
  assert.equal(wishButton(row()).getAttribute("aria-pressed"), "false");
  assert.match(wishButton(row()).getAttribute("aria-label"), /Adicionar lote 3 à lista de desejos/);
  wishButton(row()).click();
  // Clicar no coração não abre o popup.
  assert.equal(document.querySelector("#vehicle-dialog").open, false);
  assert.equal(wishButton(row()).getAttribute("aria-pressed"), "true");
  assert.ok(row().classList.contains("is-wished"));
  assert.equal(document.querySelector("#wishlist-count").textContent, "(1)");
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[3]");

  wishButton(document.querySelector("#vehicles tbody tr")).click();
  setValue(dom, onlyWished, true);
  assert.deepEqual(lots(document), [1, 3]);
  // Com "Somente desejos" o Top 20 some.
  assert.equal(document.querySelector("#ranking").hidden, true);
  // Os filtros continuam combinando com a lista.
  toggle(document, "tipo", "Carro");
  assert.deepEqual(lots(document), [3]);
  document.querySelector("#tipo-filter .multi-clear").click();

  // No popup o botão reflete e altera o mesmo estado; removido, o lote sai do resultado filtrado.
  row().querySelector("td:nth-child(5)").click();
  const dialogWish = wishButton(document.querySelector("#vehicle-dialog-actions"));
  assert.equal(dialogWish.getAttribute("aria-pressed"), "true");
  dialogWish.click();
  assert.equal(dialogWish.getAttribute("aria-pressed"), "false");
  assert.deepEqual(lots(document), [1]);
  assert.equal(document.querySelector("#wishlist-count").textContent, "(1)");
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[1]");

  // "Limpar filtros" desmarca a opção, mas não esvazia a lista.
  document.querySelector("#clear-filters").click();
  assert.equal(onlyWished.checked, false);
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
  assert.equal(document.querySelector("#ranking").hidden, false);
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[1]");
});

test("lista de desejos guardada é restaurada ao abrir a página e marca os cartões", async () => {
  const { dom, document } = await openPage(DATA, { storage: { [WISHLIST_KEY]: "[2,4,999]" } });
  // O lote 999 não está na coleta atual e não entra na contagem.
  assert.equal(document.querySelector("#wishlist-count").textContent, "(2)");
  document.querySelector("#grid-view").click();
  const wished = [...document.querySelectorAll("#result-cards .vehicle-card.is-wished")].map(card => card.querySelector(".lot-badge").textContent);
  assert.deepEqual(wished, ["Lote 2", "Lote 4"]);
  setValue(dom, document.querySelector("[name=list][value=wishlist]"), true);
  assert.equal(document.querySelectorAll("#result-cards .vehicle-card").length, 2);
});

const DISCARDED_KEY = "leilao-veiculos-descartados";
const discardButton = element => element.querySelector(".discard-button");

test("descartados: somem do resultado e do Top 20, aparecem no filtro e podem ser restaurados", async () => {
  const { dom, document } = await openPage(DATA, { storage: { [WISHLIST_KEY]: "[5]" } });
  const row = lote => [...document.querySelectorAll("#vehicles tbody tr")].find(tr => tr.firstChild.textContent === String(lote));
  const rankingLots = () => [...document.querySelectorAll("#ranking-cards .lot-badge")].map(el => el.textContent);
  assert.equal(document.querySelector("#discarded-count").textContent, "(0)");
  assert.match(discardButton(row(2)).getAttribute("aria-label"), /Descartar lote 2/);

  discardButton(row(2)).click();
  assert.equal(document.querySelector("#vehicle-dialog").open, false);
  assert.deepEqual(lots(document), [1, 3, 4, 5]);
  assert.deepEqual(rankingLots(), ["Lote 5", "Lote 1", "Lote 3", "Lote 4"]);
  assert.equal(document.querySelector("#discarded-count").textContent, "(1)");
  assert.equal(dom.window.localStorage.getItem(DISCARDED_KEY), "[2]");

  // Descartar um desejado o tira da lista de desejos.
  discardButton(row(5)).click();
  assert.equal(document.querySelector("#wishlist-count").textContent, "(0)");
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[]");

  setValue(dom, document.querySelector("[name=list][value=discarded]"), true);
  assert.deepEqual(lots(document), [2, 5]);
  assert.ok(row(2).classList.contains("is-discarded"));
  assert.equal(document.querySelector("#ranking").hidden, true);

  // No popup, desejar um descartado o restaura e atualiza o botão de descarte.
  row(2).querySelector("td:nth-child(5)").click();
  const actions = document.querySelector("#vehicle-dialog-actions");
  assert.equal(discardButton(actions).getAttribute("aria-pressed"), "true");
  wishButton(actions).click();
  assert.equal(discardButton(actions).getAttribute("aria-pressed"), "false");
  assert.deepEqual(lots(document), [5]);
  assert.equal(dom.window.localStorage.getItem(DISCARDED_KEY), "[5]");
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[2]");

  discardButton(row(5)).click();
  assert.equal(document.querySelector("#results-empty").hidden, false);
  assert.equal(document.querySelector("#discarded-count").textContent, "(0)");
});

test("descartados guardados no navegador ficam fora do resultado ao abrir a página", async () => {
  const { document } = await openPage(DATA, { storage: { [DISCARDED_KEY]: "[1,4,999]" } });
  assert.equal(document.querySelector("#discarded-count").textContent, "(2)");
  assert.deepEqual(lots(document), [2, 3, 5]);
});

test("lista de desejos inválida no navegador é ignorada", async () => {
  const { document } = await openPage(DATA, { storage: { [WISHLIST_KEY]: "{quebrado" } });
  assert.equal(document.querySelector("#wishlist-count").textContent, "(0)");
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
});

test("A partir do lote: ignora os anteriores em tudo, fica na sessão e vale para a atualização do site", async () => {
  const FROM_LOT_KEY = "leilao-veiculos-a-partir-do-lote";
  const { dom, document, calls } = await openPage(DATA, { session: { [FROM_LOT_KEY]: "3" } });
  const input = document.querySelector("#from-lot");
  assert.equal(input.value, "3");
  assert.deepEqual(calls[0], ["GET", "/api/veiculos?aPartirDoLote=3"]);
  assert.deepEqual(lots(document), [3, 4, 5]);
  assert.deepEqual(optionLabels(document, "tipo"), ["Carro:2", "Moto:1"]);
  assert.equal(document.querySelectorAll("#ranking-cards .vehicle-card").length, 3);
  assert.match(document.querySelector("#status").textContent, /3 veículos a partir do lote 3/);

  setValue(dom, input, "");
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
  assert.equal(dom.window.sessionStorage.getItem(FROM_LOT_KEY), null);
  setValue(dom, input, "5");
  assert.deepEqual(lots(document), [5]);
  assert.equal(dom.window.sessionStorage.getItem(FROM_LOT_KEY), "5");
  // Não fica no armazenamento permanente.
  assert.equal(dom.window.localStorage.getItem(FROM_LOT_KEY), null);

  dom.window.fetch = async (url, options = {}) => {
    calls.push([options.method ?? "GET", url]);
    if (url.startsWith("/api/coleta")) return { ok: true, status: 202, json: async () => ({ executando: false, erro: null }) };
    return { ok: true, status: 200, json: async () => ({ ...DATA, veiculos: DATA.veiculos.slice(4) }) };
  };
  document.querySelector("#refresh").click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(calls.slice(-2), [["POST", "/api/coleta?aPartirDoLote=5"], ["GET", "/api/veiculos?aPartirDoLote=5"]]);
  assert.deepEqual(lots(document), [5]);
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

const INSPECTIONS_KEY = "leilao-veiculos-vistorias";
const rowOf = (document, lote) => [...document.querySelectorAll("#vehicles tbody tr")].find(tr => tr.firstChild.textContent === String(lote));
const checkItem = (document, label) => [...document.querySelectorAll("#inspection-checklist .check-item")]
  .find(item => item.querySelector(".check-name").textContent === label);

test("vistoria: checklist por tipo, anotações, lista de compras e custo total guardados no navegador", async () => {
  const { dom, document } = await openPage();
  rowOf(document, 3).querySelector("td:nth-child(5)").click();
  const names = [...document.querySelectorAll("#inspection-checklist .check-name")].map(el => el.textContent);
  assert.ok(names.includes("Lataria e pintura"));
  assert.ok(!names.includes("Corrente, coroa e pinhão"));
  assert.match(document.querySelector("#inspection-summary").textContent, /^0 de \d+ itens vistos · 0 problemas$/);

  const tires = checkItem(document, "Pneus");
  assert.equal(tires.querySelector(".to-purchases").hidden, true);
  setValue(dom, tires.querySelector("input[value=problema]"), true);
  assert.equal(tires.dataset.status, "problema");
  setValue(dom, tires.querySelector(".check-note"), "dois carecas");
  setValue(dom, checkItem(document, "Chave").querySelector("input[value=ok]"), true);
  assert.match(document.querySelector("#inspection-summary").textContent, /^2 de \d+ itens vistos · 1 problema$/);

  tires.querySelector(".to-purchases").click();
  const [item, cost] = document.querySelectorAll("#purchase-list .purchase-item input");
  assert.equal(item.value, "Pneus — dois carecas");
  setValue(dom, cost, "400");
  document.querySelector("#add-purchase").click();
  const second = document.querySelectorAll("#purchase-list .purchase-item")[1];
  setValue(dom, second.querySelector("input[type=text]"), "Bateria");
  setValue(dom, second.querySelector("input[type=number]"), "350.5");
  setValue(dom, document.querySelector("#inspection-notes"), "Cheiro de queimado");
  const costs = [...document.querySelectorAll("#inspection-costs dd")].map(dd => dd.textContent.replace(/\s/g, " "));
  assert.deepEqual(costs, ["R$ 1.745,00", "R$ 750,50", "R$ 2.495,50"]);

  // Resumo na tabela e nos cartões.
  assert.equal(rowOf(document, 3).querySelector(".inspection-text").textContent.replace(/\s/g, " "), "1 problema · compras R$ 750,50");
  const stored = JSON.parse(dom.window.localStorage.getItem(INSPECTIONS_KEY))[3];
  assert.deepEqual(stored.checks.pneus, { status: "problema", note: "dois carecas" });
  assert.deepEqual(stored.purchases, [{ item: "Pneus — dois carecas", cost: 400 }, { item: "Bateria", cost: 350.5 }]);
  assert.equal(stored.notes, "Cheiro de queimado");

  // Remover item e reabrir mantém o restante.
  document.querySelector("#purchase-list .purchase-item button").click();
  rowOf(document, 1).querySelector("td:nth-child(5)").click();
  assert.equal(document.querySelectorAll("#purchase-list .purchase-item").length, 0);
  assert.ok(checkItem(document, "Corrente, coroa e pinhão"));
  rowOf(document, 3).querySelector("td:nth-child(5)").click();
  assert.equal(document.querySelectorAll("#purchase-list .purchase-item").length, 1);
  assert.equal(checkItem(document, "Pneus").querySelector("input[value=problema]").checked, true);
  assert.equal(document.querySelector("#inspection-notes").value, "Cheiro de queimado");
});

test("vistoria guardada aparece no cartão ao abrir a página", async () => {
  const storage = { [INSPECTIONS_KEY]: JSON.stringify({ 2: { checks: { pneus: { status: "problema", note: "" } }, purchases: [{ item: "Pneu", cost: 200 }], notes: "" } }) };
  const { document } = await openPage(DATA, { storage });
  document.querySelector("#grid-view").click();
  const card = [...document.querySelectorAll("#result-cards .vehicle-card")].find(el => el.querySelector(".lot-badge").textContent === "Lote 2");
  assert.equal(card.querySelector(".card-inspection").textContent.replace(/\s/g, " "), "Vistoria: 1 problema · compras R$ 200,00");
});

function readBlob(dom, blob) {
  return new Promise(resolve => {
    const reader = new dom.window.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });
}

async function importFile(dom, document, text) {
  const input = document.querySelector("#import-file");
  Object.defineProperty(input, "files", { configurable: true, value: [{ text: async () => text }] });
  input.dispatchEvent(new dom.window.Event("change"));
  await new Promise(resolve => setTimeout(resolve, 0));
}

test("exportar gera um arquivo com desejos, descartados e vistorias", async () => {
  const storage = {
    [WISHLIST_KEY]: "[1]", [DISCARDED_KEY]: "[2]",
    [INSPECTIONS_KEY]: JSON.stringify({ 3: { checks: { chave: { status: "ok", note: "" } }, purchases: [], notes: "" } }),
  };
  const { dom, document } = await openPage(DATA, { storage });
  let blob;
  let downloaded;
  dom.window.URL.createObjectURL = value => { blob = value; return "blob:teste"; };
  dom.window.URL.revokeObjectURL = () => {};
  dom.window.HTMLAnchorElement.prototype.click = function () { downloaded = this.download; };
  document.querySelector("#export-data").click();
  assert.match(downloaded, /^leilao-veiculos-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await readBlob(dom, blob));
  assert.equal(data.app, "leilao-veiculos");
  assert.deepEqual(data.listaDesejos, [1]);
  assert.deepEqual(data.descartados, [2]);
  assert.deepEqual(data.vistorias["3"].checks, { chave: { status: "ok", note: "" } });
  assert.equal(data.lotes["3"].lote, 3);
});

test("importar soma os dados aos do navegador após confirmação e rejeita arquivos inválidos", async () => {
  const { dom, document } = await openPage(DATA, { storage: { [WISHLIST_KEY]: "[5]" } });
  const message = document.querySelector("#backup-message");
  let asked;
  dom.window.confirm = text => { asked = text; return true; };

  await importFile(dom, document, "{quebrado");
  assert.match(message.textContent, /não é um JSON válido/);
  await importFile(dom, document, JSON.stringify({ app: "outro" }));
  assert.match(message.textContent, /não é um backup deste sistema/);
  assert.equal(asked, undefined);

  const file = JSON.stringify({
    app: "leilao-veiculos", versao: 1, listaDesejos: [2, 4], descartados: [4, 1],
    vistorias: { 3: { checks: { pneus: { status: "problema", note: "x" }, inventado: { status: "ok" } }, purchases: [{ item: "Pneu", cost: 100 }], notes: "" } },
  });
  dom.window.confirm = () => false;
  await importFile(dom, document, file);
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[5]");

  dom.window.confirm = text => { asked = text; return true; };
  await importFile(dom, document, file);
  assert.match(asked, /Importar 2 desejos, 1 descartado e 1 vistoria\? .*nada será apagado/);
  assert.equal(message.textContent, "Importados 2 desejos, 1 descartado e 1 vistoria, somados aos dados deste navegador.");
  // O desejo local (lote 5) é mantido.
  assert.equal(dom.window.localStorage.getItem(WISHLIST_KEY), "[5,2,4]");
  // O lote 4 estava nas duas listas: vale a lista de desejos.
  assert.equal(dom.window.localStorage.getItem(DISCARDED_KEY), "[1]");
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(INSPECTIONS_KEY))[3].checks, { pneus: { status: "problema", note: "x" } });
  assert.equal(document.querySelector("#wishlist-count").textContent, "(3)");
  assert.deepEqual(lots(document), [2, 3, 4, 5]);
  assert.equal(rowOf(document, 3).querySelector(".inspection-text").textContent.replace(/\s/g, " "), "1 problema · compras R$ 100,00");
});

test("importar mescla vistorias do mesmo lote e não duplica ao importar de novo", async () => {
  const storage = {
    [WISHLIST_KEY]: "[1]", [DISCARDED_KEY]: "[2]",
    [INSPECTIONS_KEY]: JSON.stringify({
      3: { checks: { pneus: { status: "ok", note: "dianteiro gasto" }, chave: { status: "", note: "reserva?" } },
        purchases: [{ item: "Pneu", cost: 100 }], notes: "Visto no pátio" },
      4: { checks: { freios: { status: "problema", note: "" } }, purchases: [], notes: "" },
    }),
  };
  const { dom, document } = await openPage(DATA, { storage });
  dom.window.confirm = () => true;
  const file = JSON.stringify({
    app: "leilao-veiculos", versao: 1, listaDesejos: [2], descartados: [1, 5],
    vistorias: {
      3: { checks: { pneus: { status: "problema", note: "traseiro careca" }, chave: { status: "ok", note: "" }, bateria: { status: "ok", note: "" } },
        purchases: [{ item: " pneu ", cost: 100 }, { item: "Bateria", cost: 400 }], notes: "Visto no pátio" },
      5: { checks: {}, purchases: [], notes: "Só no arquivo" },
    },
  });
  await importFile(dom, document, file);
  await importFile(dom, document, file);

  // Lote 1 desejado aqui e descartado lá; lote 2 o contrário: vale a lista de desejos.
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(WISHLIST_KEY)), [1, 2]);
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(DISCARDED_KEY)), [5]);
  const saved = JSON.parse(dom.window.localStorage.getItem(INSPECTIONS_KEY));
  assert.deepEqual(saved[3], {
    checks: {
      pneus: { status: "ok", note: "dianteiro gasto / traseiro careca" },
      chave: { status: "ok", note: "reserva?" },
      bateria: { status: "ok", note: "" },
    },
    purchases: [{ item: "Pneu", cost: 100 }, { item: "Bateria", cost: 400 }],
    notes: "Visto no pátio",
  });
  assert.deepEqual(saved[4].checks, { freios: { status: "problema", note: "" } });
  assert.equal(saved[5].notes, "Só no arquivo");
});

test("versão estática lê veiculos.json e esconde Atualizar do site", async () => {
  const { document, calls } = await openPage(DATA, { staticSite: true });
  assert.deepEqual(calls, [["GET", "/veiculos.json"]]);
  assert.equal(document.querySelector("#refresh").hidden, true);
  assert.deepEqual(lots(document), [1, 2, 3, 4, 5]);
});
