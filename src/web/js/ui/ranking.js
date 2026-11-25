import { cheapest } from "../domain/filtering.js";
import { $ } from "./dom.js";
import { createVehicleCard } from "./vehicle-card.js";

const COLLAPSED_SIZE = 4;

export function createRanking(handlers) {
  const section = $("#ranking");
  const cards = $("#ranking-cards");
  const toggle = $("#ranking-toggle");
  const empty = $("#ranking-empty");

  return {
    onToggle(listener) {
      toggle.addEventListener("click", listener);
    },
    // O Top 20 só faz sentido sobre todos os veículos; some ao exibir somente desejos ou descartados.
    render({ filtered, rankingExpanded: expanded, list }) {
      section.hidden = list !== "all";
      if (section.hidden) return;
      const ranked = cheapest(filtered);
      const shown = ranked.slice(0, expanded ? ranked.length : COLLAPSED_SIZE);
      cards.replaceChildren(...shown.map((vehicle, index) => createVehicleCard(vehicle, handlers, index + 1)));
      toggle.hidden = ranked.length <= COLLAPSED_SIZE;
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.textContent = expanded ? "Mostrar menos ↑" : `Mostrar todos (${ranked.length}) ↓`;
      empty.hidden = ranked.length > 0;
    },
  };
}
