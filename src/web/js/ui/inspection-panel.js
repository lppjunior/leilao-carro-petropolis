import { formatMoney } from "../domain/format.js";
import { checklistFor, purchasesTotal, STATUSES, summarizeInspection } from "../domain/inspection.js";
import { $, addText } from "./dom.js";

const numberOrNull = value => (value === "" || !Number.isFinite(Number(value)) ? null : Math.max(0, Number(value)));

// Checklist da vistoria e lista de compras do veículo aberto no popup; cada alteração é guardada na hora.
export function createInspectionPanel({ inspections, onChange = () => {} }) {
  const checklist = $("#inspection-checklist");
  const notes = $("#inspection-notes");
  const purchaseList = $("#purchase-list");
  const addPurchase = $("#add-purchase");
  const summary = $("#inspection-summary");
  const costs = $("#inspection-costs");
  let vehicle = null;
  let inspection = null;

  function save() {
    const saved = inspections.save(vehicle, inspection);
    renderTotals(saved);
    onChange();
  }

  function renderTotals(saved = true) {
    const { checked, problems } = summarizeInspection(inspection);
    const total = checklistFor(vehicle).length;
    summary.textContent = saved
      ? `${checked} de ${total} itens vistos · ${problems === 1 ? "1 problema" : `${problems} problemas`}`
      : "Não foi possível guardar a vistoria neste navegador.";
    summary.classList.toggle("is-error", !saved);
    const purchases = purchasesTotal(inspection);
    costs.replaceChildren();
    for (const [label, value, className] of [
      ["Custo estimado do lote", vehicle.custoEstimado],
      ["Lista de compras", purchases],
      ["Total estimado", (vehicle.custoEstimado ?? 0) + purchases, "is-total"],
    ]) {
      addText(costs, "dt", label, className);
      addText(costs, "dd", formatMoney(value), className);
    }
  }

  function addPurchaseItem(item = "") {
    inspection.purchases.push({ item, cost: null });
    save();
    renderPurchases();
    purchaseList.lastElementChild?.querySelector("input[type=number]")?.focus();
  }

  function createCheckRow(item) {
    const check = inspection.checks[item.key] ?? { status: "", note: "" };
    const row = document.createElement("div");
    row.className = "check-item";
    row.dataset.status = check.status;
    const name = addText(row, "span", item.label, "check-name");
    name.id = `check-${item.key}-label`;

    const group = document.createElement("div");
    group.className = "status-group";
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-labelledby", name.id);
    for (const status of STATUSES) {
      const label = document.createElement("label");
      label.className = `status-option status-${status.value || "none"}`;
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `check-${item.key}`;
      input.value = status.value;
      input.checked = status.value === check.status;
      label.append(input, status.label);
      group.append(label);
    }
    const note = document.createElement("input");
    note.type = "text";
    note.className = "check-note";
    note.value = check.note;
    note.placeholder = "Anotação";
    note.setAttribute("aria-label", `Anotação sobre ${item.label}`);
    const toPurchases = document.createElement("button");
    toPurchases.type = "button";
    toPurchases.className = "button button-muted to-purchases";
    toPurchases.textContent = "+ Compras";
    toPurchases.title = `Adicionar "${item.label}" à lista de compras`;
    toPurchases.hidden = check.status !== "problema";

    const update = () => {
      const status = group.querySelector("input:checked")?.value ?? "";
      row.dataset.status = status;
      toPurchases.hidden = status !== "problema";
      if (status || note.value) inspection.checks[item.key] = { status, note: note.value };
      else delete inspection.checks[item.key];
      save();
    };
    group.addEventListener("change", update);
    note.addEventListener("input", update);
    toPurchases.addEventListener("click", () => addPurchaseItem([item.label, note.value.trim()].filter(Boolean).join(" — ")));
    row.append(group, note, toPurchases);
    return row;
  }

  function createPurchaseRow(purchase, index) {
    const row = document.createElement("div");
    row.className = "purchase-item";
    const item = document.createElement("input");
    item.type = "text";
    item.value = purchase.item;
    item.placeholder = "Peça ou serviço";
    item.setAttribute("aria-label", `Item ${index + 1} da lista de compras`);
    const cost = document.createElement("input");
    cost.type = "number";
    cost.min = "0";
    cost.step = "0.01";
    cost.inputMode = "decimal";
    cost.value = purchase.cost ?? "";
    cost.placeholder = "R$";
    cost.setAttribute("aria-label", `Valor do item ${index + 1} (R$)`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-action";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", `Remover item ${index + 1} da lista de compras`);
    remove.title = "Remover item";

    item.addEventListener("input", () => {
      purchase.item = item.value;
      save();
    });
    cost.addEventListener("input", () => {
      purchase.cost = numberOrNull(cost.value);
      save();
    });
    remove.addEventListener("click", () => {
      inspection.purchases.splice(inspection.purchases.indexOf(purchase), 1);
      save();
      renderPurchases();
      addPurchase.focus();
    });
    row.append(item, cost, remove);
    return row;
  }

  function renderPurchases() {
    purchaseList.replaceChildren(...inspection.purchases.map(createPurchaseRow));
    if (!inspection.purchases.length) addText(purchaseList, "p", "Nenhum item na lista de compras.", "empty");
  }

  addPurchase.addEventListener("click", () => addPurchaseItem());
  notes.addEventListener("input", () => {
    inspection.notes = notes.value;
    save();
  });

  return {
    open(nextVehicle) {
      vehicle = nextVehicle;
      inspection = inspections.get(vehicle);
      checklist.replaceChildren(...checklistFor(vehicle).map(createCheckRow));
      notes.value = inspection.notes;
      renderPurchases();
      renderTotals();
    },
  };
}
