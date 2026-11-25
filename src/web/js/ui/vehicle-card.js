import { formatBids, formatFipeDifference, formatMoney, formatYears } from "../domain/format.js";
import { describeInspection } from "../domain/inspection.js";
import { fipeDescription, isBelowMinDiscount, realCost, realFipeDifference, vehicleName } from "../domain/vehicle.js";
import { addText, makeClickable } from "./dom.js";
import { createVehicleActions } from "./vehicle-actions.js";
import { createVehiclePhoto } from "./vehicle-photo.js";

export function createVehicleCard(vehicle, handlers, rank) {
  const card = document.createElement("article");
  card.className = "vehicle-card";
  card.classList.toggle("is-wished", Boolean(handlers.wishlist?.has(vehicle)));
  card.classList.toggle("is-discarded", Boolean(handlers.discarded?.has(vehicle)));
  makeClickable(card, () => handlers.openDetails(vehicle));

  const media = createVehiclePhoto(vehicle, "card-photo");
  const badges = document.createElement("div");
  badges.className = "card-badges";
  if (rank) addText(badges, "span", `#${rank}`, "rank-badge");
  addText(badges, "span", `Lote ${vehicle.lote}`, "lot-badge");
  media.append(badges);
  // Qualquer dado da vistoria (checklist, observação ou lista de compras) marca o veículo como verificado.
  if (handlers.inspections?.summary(vehicle)) addText(media, "span", "VERIFICADO", "verified-badge");
  card.append(media);

  const body = document.createElement("div");
  body.className = "card-body";
  const head = document.createElement("div");
  head.className = "card-heading";
  addText(head, "span", vehicle.tipo, "type-badge");
  addText(head, "span", formatYears(vehicle), "year-badge");
  body.append(head);
  addText(body, "h3", vehicleName(vehicle), "card-title");

  if (vehicle.fipe) {
    const fipe = addText(body, "s", `FIPE ${formatMoney(vehicle.fipe.valor)}`, "card-fipe");
    fipe.title = fipeDescription(vehicle);
  } else {
    addText(body, "span", "FIPE não encontrada", "card-fipe is-missing");
  }
  const priceRow = document.createElement("div");
  priceRow.className = "card-price-row";
  const inspectionSummary = handlers.inspections?.summary(vehicle);
  const purchases = inspectionSummary?.purchases ?? 0;
  // Valor em destaque: custo total (lance + comissão + taxas + lista de compras).
  addText(priceRow, "strong", formatMoney(realCost(vehicle, purchases)), "card-price").title =
    "Custo total: lance + comissão + taxas + lista de compras";
  const realDifference = realFipeDifference(vehicle, purchases);
  if (realDifference !== null) {
    const below = isBelowMinDiscount(realDifference, handlers.minDiscount?.() ?? null);
    card.classList.toggle("is-below-min", below);
    const difference = addText(priceRow, "span", formatFipeDifference(realDifference), below ? "fipe-diff is-below-min" : "fipe-diff");
    difference.title = `Diferença real para a FIPE: custo estimado + lista de compras${below ? " (desconto abaixo do mínimo)" : ""}`;
  }
  body.append(priceRow);
  addText(body, "span", vehicle.lanceAtual === null
    ? `Lance inicial ${formatMoney(vehicle.valor)} · avaliação ${formatMoney(vehicle.avaliacao)}`
    : `Lance atual ${formatMoney(vehicle.valor)} · ${formatBids(vehicle.totalLances)}`, vehicle.lanceAtual === null ? "card-hint" : "card-hint has-bids");

  addText(body, "p", [vehicle.cor, vehicle.combustivel, vehicle.placa || "sem placa"].join(" · "), "card-specs");
  if (vehicle.ressalvas.length) addText(body, "p", vehicle.ressalvas.join(" · "), "card-notes");
  const inspection = describeInspection(inspectionSummary, formatMoney);
  if (inspection) addText(body, "p", `Vistoria: ${inspection}`, "card-inspection");

  const meta = document.createElement("div");
  meta.className = "card-meta";
  addText(meta, "span", `Custo est. ${formatMoney(vehicle.custoEstimado)}`);
  meta.append(createVehicleActions(vehicle, {
    onOpenDetails: handlers.openDetails, wishlist: handlers.wishlist, discarded: handlers.discarded,
  }));
  body.append(meta);
  card.append(body);
  return card;
}
