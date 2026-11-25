import { fetchCollectionStatus, fetchVehicles, startCollection } from "./data/api.js";
import {
  DISCARDED_KEY, loadIds, loadInspections, saveIds, saveInspections, WISHLIST_KEY,
} from "./data/local-storage.js";
import { filterVehicles } from "./domain/filtering.js";
import { isEmptyInspection, normalizeInspection, summarizeInspection } from "./domain/inspection.js";
import { createVehicle } from "./domain/vehicle.js";
import { createStore } from "./store.js";
import { $ } from "./ui/dom.js";
import { createFilterForm } from "./ui/filter-form.js";
import { createRanking } from "./ui/ranking.js";
import { createResults, PAGE_SIZE } from "./ui/results.js";
import { createStatusBar } from "./ui/status-bar.js";
import { createVehicleDialog } from "./ui/vehicle-dialog.js";

const POLL_INTERVAL_MS = 1500;
const VIEW_KEY = "leilao-veiculos-visualizacao";

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

const store = createStore({ vehicles: [], filtered: [], page: 0, view: readView(), rankingExpanded: false, list: "all" });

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

const dialog = createVehicleDialog({ wishlist, discarded, inspections });
const handlers = { openDetails: vehicle => dialog.open(vehicle), wishlist, discarded, inspections };
const ranking = createRanking(handlers);
const results = createResults(handlers);
const statusBar = createStatusBar();
const form = createFilterForm({ onChange: () => applyFilters(), getLists: () => ({ wishlist: wishedIds, discarded: discardedIds }) });

function applyFilters(vehicles = store.get().vehicles, { keepPage = false } = {}) {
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

function showData(data) {
  const vehicles = data.veiculos.map(createVehicle);
  statusBar.showLoaded(data, vehicles.length);
  form.setVehicles(vehicles);
  applyFilters(vehicles);
  updateListCounts();
}

async function loadVehicles() {
  statusBar.showLoading();
  try {
    showData(await fetchVehicles());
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
    let progress = await startCollection();
    while (progress.executando) {
      statusBar.showProgress(progress);
      await wait(POLL_INTERVAL_MS);
      progress = await fetchCollectionStatus();
    }
    if (progress.erro) throw new Error(progress.erro);
    showData(await fetchVehicles());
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
results.onListView(() => setView("list"));
results.onGridView(() => setView("grid"));
statusBar.onRefresh(refreshFromSite);
statusBar.onRetry(loadVehicles);
$("#clear-filters").addEventListener("click", () => {
  form.reset();
  applyFilters();
});

loadVehicles();
