import { formatDateTime } from "../domain/format.js";
import { $ } from "./dom.js";

const STEP_LABELS = { paginas: "páginas", lotes: "lotes", fipe: "valores FIPE" };

export function createStatusBar() {
  const status = $("#status");
  const auction = $("#auction-info");
  const retry = $("#retry");
  const refresh = $("#refresh");

  return {
    onRefresh: listener => refresh.addEventListener("click", listener),
    onRetry: listener => retry.addEventListener("click", listener),
    showLoading(text = "Carregando a lista de veículos...") {
      status.textContent = text;
      retry.hidden = true;
      refresh.disabled = true;
    },
    showProgress({ etapa, feitas, total }) {
      status.textContent = total
        ? `Atualizando do site: ${STEP_LABELS[etapa] ?? etapa} ${feitas}/${total}...`
        : "Atualizando do site...";
    },
    showLoaded(data, total, fromLot = null) {
      const { leilao } = data;
      status.textContent = `Coletado em ${formatDateTime(data.coletadoEm)} · ${total.toLocaleString("pt-BR")} veículos` +
        (fromLot ? ` a partir do lote ${fromLot}` : "") +
        (data.falhas?.length ? ` · ${data.falhas.length} lote(s) não lidos` : "") +
        (data.fipe ? ` · FIPE (${data.fipe.referencia ?? "referência não informada"}): ${data.fipe.encontrados} de ${data.fipe.total}` : " · sem FIPE") +
        (data.fipe?.erro ? " (consulta incompleta)" : "");
      auction.replaceChildren();
      const link = document.createElement("a");
      link.href = leilao.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = leilao.titulo;
      auction.append(link, ` · ${leilao.situacao || "situação não informada"} · Leilão em ${formatDateTime(leilao.data)}`);
    },
    showFailure(text = "Não foi possível carregar a lista de veículos.") {
      status.textContent = text;
      retry.hidden = false;
    },
    finish() {
      refresh.disabled = false;
    },
  };
}
