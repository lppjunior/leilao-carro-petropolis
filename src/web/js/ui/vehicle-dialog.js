import { formatDateTime, formatFipeDifference, formatMoney, formatYears } from "../domain/format.js";
import { fipeBaseLabel, fipeDescription, isBelowMinDiscount, photoUrls, realCost, realFipeDifference, vehicleName } from "../domain/vehicle.js";
import { $, addText, closeOnOutsideClick } from "./dom.js";
import { purchasesTotal } from "../domain/inspection.js";
import { createInspectionPanel } from "./inspection-panel.js";
import { createVehicleActions } from "./vehicle-actions.js";

const FIELDS = [
  ["Lote", v => String(v.lote)],
  ["Tipo", v => v.tipo],
  ["Marca", v => (v.importado ? `${v.marca} (importado)` : v.marca)],
  ["Modelo / versão", v => v.versao],
  ["Ano fab./modelo", formatYears],
  ["Cor", v => v.cor],
  ["Combustível", v => v.combustivel],
  ["Placa", v => [v.placa, v.ufPlaca].filter(Boolean).join("/")],
  ["Chassi", v => v.chassi],
  ["Renavam", v => v.renavam],
  ["Motor", v => v.motor],
  ["Avaliação", v => formatMoney(v.avaliacao)],
  ["Lance inicial", v => formatMoney(v.lanceInicial)],
  ["Lance atual", v => (v.lanceAtual === null ? "Sem lances" : formatMoney(v.lanceAtual))],
  ["Valor FIPE", v => (v.fipe ? `${formatMoney(v.fipe.valor)} (${formatFipeDifference(v.fipeDiferenca)} em relação ao ${fipeBaseLabel(v)})` : "Não encontrado"), "fipe-text"],
  ["Modelo na FIPE", v => (v.fipe ? `${fipeDescription(v)} · correspondência automática, semelhança ${Math.round(v.fipe.confianca * 100)}%` : ""), "fipe-text"],
  ["Incremento", v => formatMoney(v.incremento)],
  ["Próximo lance mínimo", v => formatMoney(v.proximoLance)],
  ["Custo estimado", v => `${formatMoney(v.custoEstimado)} (valor + comissão de ${v.comissaoPercentual}% + taxas de ${formatMoney(v.taxasFixas)})`],
  ["Lista de compras", (v, { purchases, items }) => (items ? `${formatMoney(purchases)} (${items === 1 ? "1 item" : `${items} itens`})` : "Nenhum item")],
  // [porcentagem, complemento]: a porcentagem fica em destaque quando o desconto é menor que o mínimo configurado.
  ["Diferença real para a FIPE", (v, { purchases }) => (v.fipe
    ? [realFipeDifference(v, purchases), ` (custo estimado + lista de compras = ${formatMoney(realCost(v, purchases))})`]
    : "FIPE não encontrada"), "fipe-text"],
  ["Observação", v => v.observacao],
];

// `navigation.neighbors(vehicle)` devolve { previous, next, position, total } dentro do resultado filtrado;
// `navigation.go(vehicle)` abre outro veículo (e atualiza o link).
export function createVehicleDialog({ wishlist, discarded, inspections, minDiscount = () => null, navigation } = {}) {
  const dialog = $("#vehicle-dialog");
  const title = $("#vehicle-title");
  const actions = $("#vehicle-dialog-actions");
  const mainPhoto = $("#gallery-main");
  const thumbs = $("#gallery-thumbs");
  const fields = $("#vehicle-fields");
  const bidsBody = $("#bids-table tbody");
  const bidsEmpty = $("#bids-empty");
  const bidsTable = $("#bids-table");
  const previousButton = $("#previous-vehicle");
  const nextButton = $("#next-vehicle");
  const position = $("#vehicle-position");
  let neighbors = {};

  // Lista de compras do veículo aberto, que entra na diferença real para a FIPE.
  const purchasesOf = vehicle => {
    const { purchases } = inspections.get(vehicle);
    return { purchases: purchasesTotal({ purchases }), items: purchases.length };
  };
  const inspection = createInspectionPanel({ inspections, onChange: () => current && renderFields(current) });
  let current = null;
  dialog.addEventListener("close", () => { current = null; });

  closeOnOutsideClick(dialog);

  function renderNavigation() {
    neighbors = current && navigation ? navigation.neighbors(current) : {};
    previousButton.disabled = !neighbors.previous;
    nextButton.disabled = !neighbors.next;
    position.textContent = neighbors.position ? `${neighbors.position} de ${neighbors.total}` : "";
  }

  const goTo = target => {
    if (target) navigation.go(target);
  };
  previousButton.addEventListener("click", () => goTo(neighbors.previous));
  nextButton.addEventListener("click", () => goTo(neighbors.next));
  // Setas do teclado navegam, exceto enquanto se digita ou escolhe algo na vistoria.
  dialog.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "ArrowLeft") goTo(neighbors.previous);
    else if (event.key === "ArrowRight") goTo(neighbors.next);
    else return;
    event.preventDefault();
  });

  function showPhoto(url, name, index, total) {
    mainPhoto.replaceChildren();
    if (!url) {
      addText(mainPhoto, "p", "Sem fotos disponíveis.", "empty");
      return;
    }
    const image = document.createElement("img");
    image.src = url;
    image.alt = `Foto ${index + 1} de ${total} — ${name}`;
    image.referrerPolicy = "no-referrer";
    // Clicar na foto abre o arquivo original numa nova aba.
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "gallery-open";
    link.title = "Abrir foto em nova aba";
    link.setAttribute("aria-label", `${image.alt} (abre em nova aba)`);
    link.append(image);
    mainPhoto.append(link);
    for (const [i, thumb] of [...thumbs.children].entries()) thumb.setAttribute("aria-pressed", String(i === index));
  }

  function renderGallery(vehicle) {
    const photos = photoUrls(vehicle);
    const name = vehicleName(vehicle);
    thumbs.replaceChildren(...photos.map((url, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-thumb";
      button.setAttribute("aria-label", `Mostrar foto ${index + 1}`);
      const image = document.createElement("img");
      image.src = url;
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      button.append(image);
      button.addEventListener("click", () => showPhoto(url, name, index, photos.length));
      return button;
    }));
    thumbs.hidden = photos.length < 2;
    showPhoto(photos[0], name, 0, photos.length);
  }

  function renderFields(vehicle) {
    fields.replaceChildren();
    dialog.classList.remove("is-below-min");
    const extra = purchasesOf(vehicle);
    for (const [label, read, className] of FIELDS) {
      addText(fields, "dt", label);
      const value = read(vehicle, extra);
      if (!Array.isArray(value)) {
        addText(fields, "dd", value || "Não informado", className);
        continue;
      }
      const [difference, rest] = value;
      const dd = addText(fields, "dd", "", className);
      const below = isBelowMinDiscount(difference, minDiscount());
      dialog.classList.toggle("is-below-min", below);
      const percent = addText(dd, "span", formatFipeDifference(difference), below ? "fipe-percent is-below-min" : "fipe-percent");
      if (below) percent.title = "Desconto abaixo do mínimo configurado";
      dd.append(rest);
    }
    if (vehicle.ressalvas.length) {
      addText(fields, "dt", "Ressalvas");
      addText(fields, "dd", vehicle.ressalvas.join(" · "), "notes-text");
    }
  }

  function renderBids(vehicle) {
    bidsBody.replaceChildren(...vehicle.lances.map(bid => {
      const row = document.createElement("tr");
      addText(row, "td", bid.apelido || "—");
      addText(row, "td", [bid.cidade, bid.uf].filter(Boolean).join("/") || "—");
      addText(row, "td", formatDateTime(bid.data));
      addText(row, "td", formatMoney(bid.valor));
      return row;
    }));
    bidsTable.hidden = !vehicle.lances.length;
    bidsEmpty.hidden = vehicle.lances.length > 0;
  }

  return {
    open(vehicle) {
      title.textContent = `Lote ${vehicle.lote} · ${vehicleName(vehicle)}`;
      actions.replaceChildren(createVehicleActions(vehicle, { wishlist, discarded }));
      renderGallery(vehicle);
      renderFields(vehicle);
      inspection.open(vehicle);
      renderBids(vehicle);
      current = vehicle;
      renderNavigation();
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    },
    // O resultado filtrado mudou (ex.: veículo descartado no popup): recalcula anterior e próximo.
    refreshNavigation: () => current && renderNavigation(),
    // Veículo exibido no momento, ou null com o popup fechado.
    current: () => current,
    close: () => dialog.close(),
    onClose: listener => dialog.addEventListener("close", listener),
  };
}
