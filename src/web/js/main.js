import { fetchCollectionStatus, fetchVehicles, isStaticSite, startCollection } from "./data/api.js";
import { buildBackup, mergeBackup, parseBackup } from "./data/backup.js";
import {
  DISCARDED_KEY, loadIds, loadInspections, saveIds, saveInspections, WISHLIST_KEY,
} from "./data/local-storage.js";
import { filterVehicles } from "./domain/filtering.js";
import { isEmptyInspection, normalizeInspection, summarizeInspection } from "./domain/inspection.js";
import { createVehicle } from "./domain/vehicle.js";
import { createStore } from "./store.js";
import { createBackupControls } from "./ui/backup-controls.js";
import { $ } from "./ui/dom.js";
import { createFilterForm } from "./ui/filter-form.js";
import { createRanking } from "./ui/ranking.js";
import { createResults, PAGE_SIZE } from "./ui/results.js";
import { createStatusBar } from "./ui/status-bar.js";
import { createVehicleDialog } from "./ui/vehicle-dialog.js";

const POLL_INTERVAL_MS = 1500;
const VIEW_KEY = "leilao-veiculos-visualizacao";
const MIN_DISCOUNT_KEY = "leilao-veiculos-desconto-minimo";
// Guardado só na sessão (aba): o leilão anda e o ponto de corte muda de um dia para o outro.
const FROM_LOT_KEY = "leilao-veiculos-a-partir-do-lote";

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

// Desconto mínimo (%) configurado pelo usuário; null = sem destaque.
const parseMinDiscount = value =>
  (value === null || value === "" || !Number.isFinite(Number(value)) ? null : Math.min(100, Math.max(0, Number(value))));

function readMinDiscount() {
  try {
    return parseMinDiscount(localStorage.getItem(MIN_DISCOUNT_KEY));
  } catch {
    return null;
  }
}

// Primeiro lote considerado (inteiro positivo); null = todos.
const parseFromLot = value => (/^\d+$/.test(String(value ?? "").trim()) && Number(value) > 0 ? Number(value) : null);

function readFromLot() {
  try {
    return parseFromLot(sessionStorage.getItem(FROM_LOT_KEY));
  } catch {
    return null;
  }
}

let fromLot = readFromLot();
// Última coleta carregada e todos os seus veículos; `store.vehicles` guarda só os a partir de `fromLot`.
let loadedData = null;
let allVehicles = [];
const fromLotVehicles = () => allVehicles.filter(vehicle => !fromLot || vehicle.lote >= fromLot);

const store = createStore({
  vehicles: [], filtered: [], page: 0, view: readView(), rankingExpanded: false, list: "all", minDiscount: readMinDiscount(),
});

const wishedIds = loadIds(WISHLIST_KEY);
const discardedIds = loadIds(DISCARDED_KEY);

// Desejar e descartar se excluem: entrar numa lista tira o veículo da outra.
function createVehicleList(ids, key, otherIds, otherKey, name) {
  return {
    has: vehicle => ids.has(vehicle.id),
    toggle(vehicle) {
      if (ids.has(vehicle.id)) ids.delete(vehicle.id);
      else {
        ids.add(vehicle.id);
        if (otherIds.delete(vehicle.id)) saveIds(otherKey, otherIds);
      }
      if (!saveIds(key, ids)) form.showMessage(`Não foi possível guardar ${name} neste navegador.`);
      updateListCounts();
      // O veículo pode entrar ou sair do resultado (descartados somem; listas exibidas mudam).
      applyFilters(undefined, { keepPage: true });
    },
  };
}

const wishlist = createVehicleList(wishedIds, WISHLIST_KEY, discardedIds, DISCARDED_KEY, "a lista de desejos");
const discarded = createVehicleList(discardedIds, DISCARDED_KEY, wishedIds, WISHLIST_KEY, "os descartados");

const inspectionMap = loadInspections(normalizeInspection);
const inspections = {
  get: vehicle => normalizeInspection(inspectionMap.get(vehicle.id)),
  summary: vehicle => (inspectionMap.has(vehicle.id) ? summarizeInspection(inspectionMap.get(vehicle.id)) : null),
  // Retorna false se o navegador bloquear o armazenamento.
  save(vehicle, inspection) {
    if (isEmptyInspection(inspection)) inspectionMap.delete(vehicle.id);
    else inspectionMap.set(vehicle.id, normalizeInspection(inspection));
    store.set({});
    return saveInspections(inspectionMap);
  },
};

const minDiscount = () => store.get().minDiscount;
// Posição do último veículo aberto no resultado: se ele sair do resultado (descartado), as setas seguem dali.
let lastPosition = -1;
const navigation = {
  neighbors(vehicle) {
    const { filtered } = store.get();
    const index = filtered.findIndex(item => item.id === vehicle.id);
    if (index === -1) {
      return { previous: filtered[lastPosition - 1], next: filtered[Math.max(lastPosition, 0)], position: null, total: filtered.length };
    }
    lastPosition = index;
    return { previous: filtered[index - 1], next: filtered[index + 1], position: index + 1, total: filtered.length };
  },
  // Troca o veículo sem criar entrada nova no histórico: Voltar continua fechando o popup.
  go(vehicle) {
    dialog.open(vehicle);
    history.replaceState(null, "", vehicleHash(vehicle));
  },
};
const dialog = createVehicleDialog({ wishlist, discarded, inspections, minDiscount, navigation });
const handlers = { openDetails, wishlist, discarded, inspections, minDiscount };
const ranking = createRanking(handlers);
const results = createResults(handlers);
const statusBar = createStatusBar();
const backup = createBackupControls({
  onExport: () => ({
    data: buildBackup({ wishlist: wishedIds, discarded: discardedIds, inspections: inspectionMap, vehicles: store.get().vehicles }),
    fileName: `leilao-veiculos-${new Date().toISOString().slice(0, 10)}.json`,
  }),
  onImport: importBackup,
});
const form = createFilterForm({ onChange: () => applyFilters(), getLists: () => ({ wishlist: wishedIds, discarded: discardedIds }) });

function applyFilters(vehicles = fromLotVehicles(), { keepPage = false } = {}) {
  const criteria = form.criteria();
  if (!criteria) return;
  const filtered = filterVehicles(vehicles, criteria);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  store.set({ vehicles, filtered, list: criteria.list, page: keepPage ? Math.min(store.get().page, lastPage) : 0 });
}

// Conta apenas lotes presentes na coleta atual (lotes de leilões antigos continuam guardados).
function updateListCounts() {
  const { vehicles } = store.get();
  form.setListCounts({
    wishlist: vehicles.filter(vehicle => wishedIds.has(vehicle.id)).length,
    discarded: vehicles.filter(vehicle => discardedIds.has(vehicle.id)).length,
  });
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function replaceSet(target, source) {
  target.clear();
  source.forEach(value => target.add(value));
}

// Soma desejos, descartados e vistorias do arquivo aos deste navegador, sem apagar nada.
function importBackup(text) {
  let imported;
  try {
    imported = parseBackup(text);
  } catch (error) {
    backup.showMessage(`Não foi possível importar: ${error.message}`, true);
    return;
  }
  const description = `${plural(imported.wishlist.size, "desejo", "desejos")}, ` +
    `${plural(imported.discarded.size, "descartado", "descartados")} e ${plural(imported.inspections.size, "vistoria", "vistorias")}`;
  if (!window.confirm(`Importar ${description}? Eles serão somados ao que já está guardado neste navegador; nada será apagado.`)) return;
  const merged = mergeBackup({ wishlist: wishedIds, discarded: discardedIds, inspections: inspectionMap }, imported);
  replaceSet(wishedIds, merged.wishlist);
  replaceSet(discardedIds, merged.discarded);
  inspectionMap.clear();
  merged.inspections.forEach((inspection, id) => inspectionMap.set(id, inspection));
  const saved = [saveIds(WISHLIST_KEY, wishedIds), saveIds(DISCARDED_KEY, discardedIds), saveInspections(inspectionMap)].every(Boolean);
  updateListCounts();
  applyFilters(undefined, { keepPage: true });
  backup.showMessage(saved
    ? `Importados ${description}, somados aos dados deste navegador.`
    : "Importado, mas o navegador bloqueou o armazenamento: os dados valem só até recarregar a página.", !saved);
}

// Cada veículo aberto tem um link próprio (#veiculo-<id>), que abre o popup direto.
const VEHICLE_HASH = /^#veiculo-(\d+)$/;
const vehicleHash = vehicle => `#veiculo-${vehicle.id}`;
const hashVehicleId = () => Number(VEHICLE_HASH.exec(location.hash)?.[1] ?? NaN);
// true quando o link foi criado ao abrir o popup: fechar volta no histórico em vez de deixar uma entrada a mais.
let pushedHash = false;

function openDetails(vehicle) {
  dialog.open(vehicle);
  if (location.hash !== vehicleHash(vehicle)) {
    history.pushState(null, "", vehicleHash(vehicle));
    pushedHash = true;
  }
}

dialog.onClose(() => {
  if (!VEHICLE_HASH.test(location.hash)) return;
  if (pushedHash) history.back();
  else history.replaceState(null, "", location.pathname + location.search);
  pushedHash = false;
});

// Abre ou fecha o popup conforme o endereço (link aberto, voltar e avançar do navegador).
function syncDetailsWithUrl() {
  const id = hashVehicleId();
  if (Number.isNaN(id)) {
    pushedHash = false;
    if (dialog.current()) dialog.close();
    return;
  }
  if (dialog.current()?.id === id) return;
  const { vehicles } = store.get();
  if (!vehicles.length) return;
  const vehicle = vehicles.find(item => item.id === id);
  if (vehicle) dialog.open(vehicle);
  else {
    history.replaceState(null, "", location.pathname + location.search);
    form.showMessage("O veículo do link não está na coleta atual.");
  }
}

window.addEventListener("popstate", syncDetailsWithUrl);
window.addEventListener("hashchange", syncDetailsWithUrl);

function showData(data) {
  loadedData = data;
  allVehicles = data.veiculos.map(createVehicle);
  renderFromLot();
}

// Lotes anteriores a `fromLot` saem de tudo: resultado, Top 20, opções dos filtros, contagens, navegação e links.
function renderFromLot() {
  if (!loadedData) return;
  const vehicles = fromLotVehicles();
  statusBar.showLoaded(loadedData, vehicles.length, fromLot);
  form.setVehicles(vehicles);
  applyFilters(vehicles);
  updateListCounts();
  syncDetailsWithUrl();
}

async function loadVehicles() {
  statusBar.showLoading();
  try {
    showData(await fetchVehicles(fromLot));
  } catch (error) {
    console.error("Erro ao carregar os veículos:", error);
    statusBar.showFailure();
  } finally {
    statusBar.finish();
  }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Pede ao servidor uma nova coleta no site e acompanha o andamento até terminar.
async function refreshFromSite() {
  statusBar.showLoading("Iniciando a atualização a partir do site...");
  try {
    let progress = await startCollection(fromLot);
    while (progress.executando) {
      statusBar.showProgress(progress);
      await wait(POLL_INTERVAL_MS);
      progress = await fetchCollectionStatus();
    }
    if (progress.erro) throw new Error(progress.erro);
    showData(await fetchVehicles(fromLot));
  } catch (error) {
    console.error("Erro ao atualizar a partir do site:", error);
    statusBar.showFailure("Não foi possível atualizar a partir do site. Os dados anteriores foram mantidos.");
  } finally {
    statusBar.finish();
  }
}

function setView(view) {
  store.set({ view });
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Preferência apenas de conveniência; ignorar se o armazenamento estiver bloqueado.
  }
}

store.subscribe(state => {
  ranking.render(state);
  results.render(state);
  dialog.refreshNavigation();
});
ranking.onToggle(() => store.set({ rankingExpanded: !store.get().rankingExpanded }));
results.onPrevious(() => {
  store.set({ page: store.get().page - 1 });
  $("#results-title").scrollIntoView({ block: "start" });
});
results.onNext(() => {
  store.set({ page: store.get().page + 1 });
  $("#results-title").scrollIntoView({ block: "start" });
});
const minDiscountInput = $("#min-discount");
minDiscountInput.value = store.get().minDiscount ?? "";
minDiscountInput.addEventListener("input", () => {
  const value = parseMinDiscount(minDiscountInput.value);
  store.set({ minDiscount: value });
  try {
    if (value === null) localStorage.removeItem(MIN_DISCOUNT_KEY);
    else localStorage.setItem(MIN_DISCOUNT_KEY, String(value));
  } catch {
    // Preferência apenas de conveniência; ignorar se o armazenamento estiver bloqueado.
  }
});
const fromLotInput = $("#from-lot");
fromLotInput.value = fromLot ?? "";
fromLotInput.addEventListener("input", () => {
  fromLot = parseFromLot(fromLotInput.value);
  renderFromLot();
  try {
    if (fromLot === null) sessionStorage.removeItem(FROM_LOT_KEY);
    else sessionStorage.setItem(FROM_LOT_KEY, String(fromLot));
  } catch {
    // Preferência apenas de conveniência; ignorar se o armazenamento estiver bloqueado.
  }
});
results.onListView(() => setView("list"));
results.onGridView(() => setView("grid"));
// Na versão estática a coleta é feita antes de publicar (npm run coletar).
if (isStaticSite()) $("#refresh").hidden = true;
else statusBar.onRefresh(refreshFromSite);
statusBar.onRetry(loadVehicles);
$("#clear-filters").addEventListener("click", () => {
  form.reset();
  applyFilters();
});

loadVehicles();
