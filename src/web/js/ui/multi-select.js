import { normalize } from "../domain/text.js";

const MAX_VISIBLE_OPTIONS = 150;

// Menu suspenso de seleção múltipla com busca e contagem de veículos por opção.
// Estrutura esperada: <details class="multi-select"><summary><span/></summary><div class="multi-menu">…</div></details>
export function createMultiSelect(root, { placeholder, onSelectionChange, dropUnavailable = false }) {
  const search = root.querySelector("input[type=search]");
  const list = root.querySelector(".multi-options");
  const count = root.querySelector(".multi-count");
  const summary = root.querySelector("summary span");
  const selected = new Set();
  let options = [];

  function renderSummary() {
    const values = [...selected];
    summary.textContent = values.length === 0 ? placeholder
      : values.length === 1 ? (options.find(option => option.value === values[0])?.label ?? values[0])
        : `${values.length} selecionados`;
    root.classList.toggle("is-active", values.length > 0);
  }

  function createOption(option) {
    const label = document.createElement("label");
    label.className = "multi-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = option.value;
    checkbox.checked = selected.has(option.value);
    const text = document.createElement("span");
    text.textContent = option.label;
    const badge = document.createElement("small");
    badge.textContent = option.count.toLocaleString("pt-BR");
    label.append(checkbox, text, badge);
    return label;
  }

  function render() {
    renderSummary();
    const term = normalize(search.value);
    const matches = options.filter(option => normalize(option.label).includes(term));
    matches.sort((a, b) => Number(selected.has(b.value)) - Number(selected.has(a.value)) ||
      b.count - a.count || a.label.localeCompare(b.label, "pt-BR", { numeric: true }));
    list.replaceChildren(...matches.slice(0, MAX_VISIBLE_OPTIONS).map(createOption));
    count.textContent = matches.length > MAX_VISIBLE_OPTIONS
      ? `Mostrando ${MAX_VISIBLE_OPTIONS} de ${matches.length} opções. Digite para refinar.`
      : matches.length ? "" : "Nenhuma opção encontrada.";
  }

  search.addEventListener("input", render);
  list.addEventListener("change", ({ target }) => {
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    onSelectionChange(target.value);
  });
  root.querySelector(".multi-clear").addEventListener("click", () => {
    selected.clear();
    onSelectionChange(null);
  });

  return {
    root,
    selected,
    // Seleções que deixaram de existir: nos filtros em cascata (tipo → marca → modelo) são removidas;
    // nos demais continuam marcadas, com contagem zero, para não se perderem ao mudar outro filtro.
    // Retorna true se alguma seleção foi removida.
    setOptions(newOptions) {
      const available = new Set(newOptions.map(option => option.value));
      let dropped = false;
      if (dropUnavailable) {
        for (const value of selected) {
          if (!available.has(value)) dropped = selected.delete(value);
        }
      }
      const orphans = [...selected].filter(value => !available.has(value)).map(value => ({
        value, label: options.find(option => option.value === value)?.label ?? value, count: 0,
      }));
      options = [...newOptions, ...orphans];
      render();
      return dropped;
    },
    select(values) {
      for (const value of values) if (typeof value === "string" && value) selected.add(value);
    },
    reset() {
      selected.clear();
      search.value = "";
      root.open = false;
    },
    focusOption(value) {
      [...list.querySelectorAll("input")].find(input => input.value === value)?.focus();
    },
    close() {
      root.open = false;
    },
  };
}
