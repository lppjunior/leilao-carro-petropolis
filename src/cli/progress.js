const LABELS = { paginas: "Páginas", lotes: "Lotes", fipe: "FIPE" };

// Mostra o andamento na mesma linha do terminal (ou a cada 25 itens quando a saída não é um terminal).
function createProgressReporter() {
  let lastLine = "";
  const report = ({ etapa, feitas, total }) => {
    const line = `${LABELS[etapa] ?? etapa}: ${feitas}/${total}`;
    if (line === lastLine) return;
    const changedStep = !lastLine.startsWith(LABELS[etapa] ?? etapa);
    lastLine = line;
    if (process.stdout.isTTY) process.stdout.write(`${changedStep ? "\n" : "\r"}${line}   `);
    else if (feitas === total || feitas % 25 === 0) console.log(line);
  };
  report.done = () => {
    if (process.stdout.isTTY && lastLine) process.stdout.write("\n");
  };
  return report;
}

module.exports = { createProgressReporter };
