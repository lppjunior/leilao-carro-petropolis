import { siteUrl } from "../domain/vehicle.js";
import { createIcon, ICON_PATHS } from "./icons.js";

function createExternalLink(href) {
  if (!href) return document.createElement("span");
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

// Elementos indisponíveis (<span>) permanecem visíveis, mas desabilitados.
function decorate(element, label, iconPath) {
  const available = element.tagName !== "SPAN";
  const description = available ? label : `${label} — indisponível`;
  element.classList.add("icon-action");
  element.title = description;
  element.setAttribute("aria-label", description);
  if (!available) element.setAttribute("aria-disabled", "true");
  element.replaceChildren(createIcon(iconPath));
  return element;
}

// Alterna o veículo numa lista; o próprio botão reflete o estado (útil no popup, que não é redesenhado).
function createListButton(vehicle, list, { className, icon, addLabel, removeLabel }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `icon-action ${className}`;
  button.append(createIcon(icon));
  const render = () => {
    const inList = list.has(vehicle);
    const label = inList ? removeLabel(vehicle) : addLabel(vehicle);
    button.setAttribute("aria-pressed", String(inList));
    button.setAttribute("aria-label", label);
    button.title = label;
  };
  button.addEventListener("click", () => {
    list.toggle(vehicle);
    render();
  });
  // O outro botão do mesmo veículo pode ter mudado este estado (desejar tira dos descartados e vice-versa).
  button.render = render;
  render();
  return button;
}

const WISH_BUTTON = {
  className: "wish-button", icon: ICON_PATHS.heart,
  addLabel: v => `Adicionar lote ${v.lote} à lista de desejos`,
  removeLabel: v => `Remover lote ${v.lote} da lista de desejos`,
};
const DISCARD_BUTTON = {
  className: "discard-button", icon: ICON_PATHS.discard,
  addLabel: v => `Descartar lote ${v.lote}`,
  removeLabel: v => `Restaurar lote ${v.lote} (tirar dos descartados)`,
};

export function createVehicleActions(vehicle, { onOpenDetails, wishlist, discarded } = {}) {
  const container = document.createElement("div");
  container.className = "action-links";
  const listButtons = [];
  if (wishlist) listButtons.push(createListButton(vehicle, wishlist, WISH_BUTTON));
  if (discarded) listButtons.push(createListButton(vehicle, discarded, DISCARD_BUTTON));
  for (const button of listButtons) {
    button.addEventListener("click", () => listButtons.forEach(other => other.render()));
    container.append(button);
  }
  container.append(decorate(createExternalLink(siteUrl(vehicle)), `Abrir lote ${vehicle.lote} no site da leiloeira`, ICON_PATHS.external));
  if (onOpenDetails) {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => onOpenDetails(vehicle));
    container.append(decorate(button, `Ver detalhes do lote ${vehicle.lote}`, ICON_PATHS.details));
  }
  return container;
}
