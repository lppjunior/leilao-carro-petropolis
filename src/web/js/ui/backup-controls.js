import { $ } from "./dom.js";

// Botões do topo para exportar e importar o arquivo com desejos, descartados e vistorias.
export function createBackupControls({ onExport, onImport }) {
  const exportButton = $("#export-data");
  const importButton = $("#import-data");
  const fileInput = $("#import-file");
  const message = $("#backup-message");

  exportButton.addEventListener("click", () => {
    const { data, fileName } = onExport();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });
  importButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const [file] = fileInput.files;
    fileInput.value = "";
    if (file) onImport(await file.text());
  });

  return {
    showMessage(text, isError = false) {
      message.textContent = text;
      message.classList.toggle("is-error", isError);
    },
  };
}
