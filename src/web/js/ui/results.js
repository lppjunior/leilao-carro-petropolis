import { formatFipeDifference, formatMoney, formatYears } from "../domain/format.js";
import { describeInspection } from "../domain/inspection.js";
import { fipeDescription } from "../domain/vehicle.js";
import { $, addText, makeClickable } from "./dom.js";
import { createVehicleActions } from "./vehicle-actions.js";
import { createVehicleCard } from "./vehicle-card.js";
import { createVehiclePhoto } from "./vehicle-photo.js";

export const PAGE_SIZE = 50;

function createRow(vehicle, handlers) {
  const tr = document.createElement("tr");
  makeClickable(tr, () => handlers.openDetails(vehicle));
  tr.classList.toggle("is-wished", Boolean(handlers.wishlist?.has(vehicle)));
  tr.classList.toggle("is-discarded", Boolean(handlers.discarded?.has(vehicle)));

  addText(tr, "td", String(vehicle.lote), "num");
  const photo = document.createElement("td");
  photo.append(createVehiclePhoto(vehicle, "row-photo"));
  tr.append(photo);
  const actions = document.createElement("td");
  actions.className = "row-actions";
  actions.append(createVehicleActions(vehicle, {
    onOpenDetails: handlers.openDetails, wishlist: handlers.wishlist, discarded: handlers.discarded,
  }));
  tr.append(actions);

  const values = [vehicle.tipo, vehicle.marca, vehicle.versao, formatYears(vehicle), vehicle.cor, vehicle.combustivel,
    vehicle.placa || "—"];
  for (const value of values) addText(tr, "td", value);
  addText(tr, "td", formatMoney(vehicle.avaliacao), "num");
  addText(tr, "td", formatMoney(vehicle.fipe?.valor), "num").title = fipeDescription(vehicle);
  addText(tr, "td", formatMoney(vehicle.valor), `num price${vehicle.lanceAtual === null ? "" : " has-bids"}`);
  addText(tr, "td", formatFipeDifference(vehicle.fipeDiferenca), vehicle.fipeDiferenca === null ? "num" : "num fipe-diff");
  addText(tr, "td", String(vehicle.totalLances), "num");
  addText(tr, "td", formatMoney(vehicle.custoEstimado), "num");
  const inspection = describeInspection(handlers.inspections?.summary(vehicle), formatMoney);
  addText(tr, "td", inspection ?? "—", inspection ? "inspection-text" : "");
  addText(tr, "td", vehicle.ressalvas.join(" · ") || "—", vehicle.ressalvas.length ? "notes-text" : "");
  return tr;
}

export function createResults(handlers) {
  const table = $("#vehicles");
  const body = table.querySelector("tbody");
  const tableWrap = $("#table-wrap");
  const cards = $("#result-cards");
  const empty = $("#results-empty");
  const count = $("#result-count");
  const pagination = $("#pagination");
  const previous = $("#previous");
  const next = $("#next");
  const pageInfo = $("#page-info");
  const listView = $("#list-view");
  const gridView = $("#grid-view");

  return {
    onPrevious: listener => previous.addEventListener("click", listener),
    onNext: listener => next.addEventListener("click", listener),
    onListView: listener => listView.addEventListener("click", listener),
    onGridView: listener => gridView.addEventListener("click", listener),
    render({ filtered, page, view }) {
      const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
      body.replaceChildren(...(view === "list" ? visible.map(vehicle => createRow(vehicle, handlers)) : []));
      cards.replaceChildren(...(view === "grid" ? visible.map(vehicle => createVehicleCard(vehicle, handlers)) : []));
      table.hidden = view !== "list" || !visible.length;
      tableWrap.hidden = view !== "list";
      cards.hidden = view !== "grid" || !visible.length;
      empty.hidden = filtered.length > 0;
      count.textContent = `(${filtered.length.toLocaleString("pt-BR")} veículos)`;
      const pages = Math.ceil(filtered.length / PAGE_SIZE);
      pagination.hidden = pages <= 1;
      pageInfo.textContent = `Página ${page + 1} de ${pages}`;
      previous.disabled = page === 0;
      next.disabled = page >= pages - 1;
      listView.setAttribute("aria-pressed", String(view === "list"));
      gridView.setAttribute("aria-pressed", String(view === "grid"));
    },
  };
}
