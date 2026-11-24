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

export function createVehicleActions(vehicle, { onOpenDetails } = {}) {
  const container = document.createElement("div");
  container.className = "action-links";
  container.append(decorate(createExternalLink(siteUrl(vehicle)), `Abrir lote ${vehicle.lote} no site da leiloeira`, ICON_PATHS.external));
  if (onOpenDetails) {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => onOpenDetails(vehicle));
    container.append(decorate(button, `Ver detalhes do lote ${vehicle.lote}`, ICON_PATHS.details));
  }
  return container;
}
