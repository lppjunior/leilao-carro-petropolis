import { fetchCollectionStatus, fetchVehicles, startCollection } from "./data/api.js";
import { filterVehicles } from "./domain/filtering.js";
import { createVehicle } from "./domain/vehicle.js";
import { createStore } from "./store.js";
import { $ } from "./ui/dom.js";
import { createFilterForm } from "./ui/filter-form.js";
import { createRanking } from "./ui/ranking.js";
import { createResults } from "./ui/results.js";
import { createSavedFilters } from "./ui/saved-filters.js";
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

const store = createStore({ vehicles: [], filtered: [], page: 0, view: readView(), rankingExpanded: false });

const dialog = createVehicleDialog();
const handlers = { openDetails: vehicle => dialog.open(vehicle) };
const ranking = createRanking(handlers);
const results = createResults(handlers);
const statusBar = createStatusBar();
const form = createFilterForm({ onChange: () => applyFilters() });
const savedFilters = createSavedFilters(form, { onApply: () => applyFilters() });

function applyFilters(vehicles = store.get().vehicles) {
  const criteria = form.criteria();
  if (!criteria) return;
  store.set({ vehicles, filtered: filterVehicles(vehicles, criteria), page: 0 });
}

function showData(data) {
  const vehicles = data.veiculos.map(createVehicle);
  statusBar.showLoaded(data, vehicles.length);
  form.setVehicles(vehicles);
  applyFilters(vehicles);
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
  savedFilters.clearSelection();
  applyFilters();
});

loadVehicles();
