import { buildFacetOptions, FACETS, hasValidRanges, rangeOf } from "../domain/filtering.js";
import { $ } from "./dom.js";
import { createMultiSelect } from "./multi-select.js";

const FIELD_NAMES = ["search", "minYear", "maxYear", "minPrice", "maxPrice", "sort", "noBidsOnly", "cleanOnly"];
const MULTI_FILTERS = [
  ["tipo", "Todos", true],
  ["marca", "Todas", true],
  ["modelo", "Todos", true],
  ["cor", "Todas", false],
  ["combustivel", "Todos", false],
  ["notes", "Todas", false],
];
const CASCADE_DEPTH = 3;

const numberOrNull = field => (field.value === "" ? null : Number(field.value));

export function createFilterForm({ onChange }) {
  const form = $("#filters");
  const fields = form.elements;
  const message = $("#filter-message");
  const priceChips = [...document.querySelectorAll("[data-price-range]")];
  let vehicles = [];

  const multis = {};
  for (const [key, placeholder, dropUnavailable] of MULTI_FILTERS) {
    multis[key] = createMultiSelect($(`#${key}-filter`), {
      placeholder,
      dropUnavailable,
      onSelectionChange: value => {
        onChange();
        if (value) multis[key].focusOption(value);
      },
    });
  }
  const multiList = Object.values(multis);

  function readCriteria() {
    return {
      search: fields.search.value,
      ...Object.fromEntries(FACETS.map(facet => [facet.key, multis[facet.key].selected])),
      notes: multis.notes.selected,
      minYear: numberOrNull(fields.minYear),
      maxYear: numberOrNull(fields.maxYear),
      minPrice: numberOrNull(fields.minPrice),
      maxPrice: numberOrNull(fields.maxPrice),
      sort: fields.sort.value,
      noBidsOnly: fields.noBidsOnly.checked,
      cleanOnly: fields.cleanOnly.checked,
    };
  }

  // Recalcula as opções; se a cascata removeu seleções, recalcula de novo até estabilizar.
  function refreshOptions() {
    for (let pass = 0; pass <= CASCADE_DEPTH; pass++) {
      const options = buildFacetOptions(vehicles, readCriteria());
      let dropped = false;
      for (const [key] of MULTI_FILTERS) dropped = multis[key].setOptions(options[key]) || dropped;
      if (!dropped) return;
    }
  }

  function renderPriceChips() {
    const min = fields.minPrice.value;
    const max = fields.maxPrice.value;
    for (const chip of priceChips) {
      const [chipMin, chipMax] = chip.dataset.priceRange.split("-");
      chip.setAttribute("aria-pressed", String(chipMin === min && chipMax === max));
    }
  }

  function isValid() {
    return form.checkValidity() && hasValidRanges({
      minYear: numberOrNull(fields.minYear), maxYear: numberOrNull(fields.maxYear),
      minPrice: numberOrNull(fields.minPrice), maxPrice: numberOrNull(fields.maxPrice),
    });
  }

  form.addEventListener("submit", event => event.preventDefault());
  // Texto e números filtram enquanto se digita; selects e caixas de seleção, ao mudar.
  const isDiscrete = target => target.tagName === "SELECT" || target.type === "checkbox";
  form.addEventListener("input", ({ target }) => {
    if (!target.closest(".multi-select") && !isDiscrete(target)) onChange();
  });
  form.addEventListener("change", ({ target }) => {
    if (!target.closest(".multi-select") && isDiscrete(target)) onChange();
  });
  // A ordenação fica no cabeçalho dos resultados (associada ao formulário pelo atributo form).
  fields.sort.addEventListener("change", onChange);
  for (const chip of priceChips) {
    chip.addEventListener("click", () => {
      const [min, max] = chip.dataset.priceRange.split("-");
      const active = chip.getAttribute("aria-pressed") === "true";
      fields.minPrice.value = active ? "" : min;
      fields.maxPrice.value = active ? "" : max;
      onChange();
    });
  }
  for (const multi of multiList) {
    multi.root.addEventListener("toggle", () => {
      if (!multi.root.open) return;
      multiList.filter(other => other !== multi).forEach(other => other.close());
      multi.root.querySelector("input[type=search]").focus();
    });
  }
  document.addEventListener("click", ({ target }) => {
    if (!target.closest(".multi-select")) multiList.forEach(multi => multi.close());
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const multi = multiList.find(item => item.root.open && item.root.contains(event.target));
    if (!multi) return;
    event.preventDefault();
    multi.close();
    multi.root.querySelector("summary").focus();
  });

  return {
    isValid,
    // Atualiza as opções conforme os filtros atuais e devolve os critérios (ou null se inválidos).
    criteria() {
      refreshOptions();
      renderPriceChips();
      if (!isValid()) {
        message.textContent = "Verifique os filtros: o mínimo não pode ser maior que o máximo.";
        return null;
      }
      message.textContent = "";
      return readCriteria();
    },
    showMessage(text) {
      message.textContent = text;
    },
    setVehicles(list) {
      vehicles = list;
      const years = rangeOf(list, vehicle => vehicle.anoModelo);
      const prices = rangeOf(list, vehicle => vehicle.valor);
      fields.minYear.placeholder = years ? String(years.min) : "";
      fields.maxYear.placeholder = years ? String(years.max) : "";
      fields.minPrice.placeholder = prices ? String(Math.floor(prices.min)) : "";
      fields.maxPrice.placeholder = prices ? String(Math.ceil(prices.max)) : "";
    },
    reset() {
      form.reset();
      multiList.forEach(multi => multi.reset());
    },
    snapshot() {
      return {
        ...Object.fromEntries(FIELD_NAMES.map(key => [key, fields[key].type === "checkbox" ? fields[key].checked : fields[key].value])),
        ...Object.fromEntries(MULTI_FILTERS.map(([key]) => [key, [...multis[key].selected]])),
      };
    },
    restore(saved) {
      this.reset();
      for (const key of FIELD_NAMES) {
        if (fields[key].type === "checkbox") fields[key].checked = Boolean(saved[key]);
        else if (typeof saved[key] === "string") fields[key].value = saved[key];
      }
      if (!fields.sort.value) fields.sort.value = "lote";
      for (const [key] of MULTI_FILTERS) {
        if (Array.isArray(saved[key])) multis[key].select(saved[key]);
      }
    },
  };
}
