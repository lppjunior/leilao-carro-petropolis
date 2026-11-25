// Vistoria feita no pátio: checklist de itens e lista de compras para estimar o custo de deixar o veículo rodando.
const MOTO = "Moto";
const CARRO = "Carro";

// `tipos` ausente = vale para carro e moto.
export const CHECKLIST = [
  { key: "documento", label: "Placa e documentação" },
  { key: "chave", label: "Chave" },
  { key: "lataria", label: "Lataria e pintura", tipos: [CARRO] },
  { key: "carenagem", label: "Carenagem e tanque", tipos: [MOTO] },
  { key: "vidros", label: "Vidros e retrovisores", tipos: [CARRO] },
  { key: "retrovisores", label: "Retrovisores", tipos: [MOTO] },
  { key: "farois", label: "Faróis, lanternas e setas" },
  { key: "pneus", label: "Pneus" },
  { key: "rodas", label: "Rodas" },
  { key: "motor", label: "Motor (vazamentos, ruídos, peças faltando)" },
  { key: "cambio", label: "Câmbio e embreagem" },
  { key: "transmissao", label: "Corrente, coroa e pinhão", tipos: [MOTO] },
  { key: "freios", label: "Freios" },
  { key: "suspensao", label: "Suspensão" },
  { key: "escapamento", label: "Escapamento" },
  { key: "bateria", label: "Bateria e parte elétrica" },
  { key: "painel", label: "Painel" },
  { key: "guidao", label: "Guidão, manetes e cabos", tipos: [MOTO] },
  { key: "banco", label: "Banco" },
  { key: "interior", label: "Interior (forração, tapetes, cintos)", tipos: [CARRO] },
];

export const STATUSES = [
  { value: "", label: "Não visto" },
  { value: "ok", label: "OK" },
  { value: "problema", label: "Problema" },
];

export function checklistFor(vehicle) {
  return CHECKLIST.filter(item => !item.tipos || item.tipos.includes(vehicle.tipo));
}

export function emptyInspection() {
  return { checks: {}, purchases: [], notes: "" };
}

const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const cost = value => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);

// Aceita somente o formato conhecido; usado ao ler do navegador e ao importar um arquivo.
export function normalizeInspection(raw) {
  const inspection = emptyInspection();
  if (!raw || typeof raw !== "object") return inspection;
  const keys = new Set(CHECKLIST.map(item => item.key));
  for (const [key, check] of Object.entries(raw.checks ?? {})) {
    if (!keys.has(key) || !check || typeof check !== "object") continue;
    const status = STATUSES.some(s => s.value === check.status) ? check.status : "";
    const note = text(check.note, 500);
    if (status || note) inspection.checks[key] = { status, note };
  }
  if (Array.isArray(raw.purchases)) {
    inspection.purchases = raw.purchases
      .filter(item => item && typeof item === "object")
      .map(item => ({ item: text(item.item, 200), cost: cost(item.cost) }))
      .slice(0, 200);
  }
  inspection.notes = text(raw.notes, 5000);
  return inspection;
}

// Junta dois textos sem repetir o que um já contém.
function joinText(a, b, separator) {
  if (!b.trim() || a.includes(b)) return a;
  if (!a.trim() || b.includes(a)) return b;
  return `${a}${separator}${b}`;
}

const purchaseKey = purchase => `${purchase.item.trim().toLowerCase()}|${purchase.cost}`;

// Mescla a vistoria vinda de outro aparelho sem perder nada da local: a situação marcada aqui prevalece,
// observações diferentes são somadas e itens de compra novos entram na lista.
export function mergeInspections(local, imported) {
  const merged = { checks: { ...local.checks }, purchases: [...local.purchases], notes: joinText(local.notes, imported.notes, "\n\n") };
  for (const [key, check] of Object.entries(imported.checks)) {
    const current = merged.checks[key];
    merged.checks[key] = current ? { status: current.status || check.status, note: joinText(current.note, check.note, " / ") } : check;
  }
  const known = new Set(merged.purchases.map(purchaseKey));
  for (const purchase of imported.purchases) {
    if (!known.has(purchaseKey(purchase))) merged.purchases.push(purchase);
    known.add(purchaseKey(purchase));
  }
  return normalizeInspection(merged);
}

export function isEmptyInspection(inspection) {
  return !Object.keys(inspection.checks).length && !inspection.purchases.length && !inspection.notes.trim();
}

export function purchasesTotal(inspection) {
  return inspection.purchases.reduce((sum, item) => sum + (item.cost ?? 0), 0);
}

export function summarizeInspection(inspection) {
  const checks = Object.values(inspection.checks);
  return {
    checked: checks.filter(check => check.status).length,
    problems: checks.filter(check => check.status === "problema").length,
    purchases: purchasesTotal(inspection),
  };
}

// "2 problemas · compras R$ 450,00" (null quando nada foi anotado).
export function describeInspection(summary, formatMoney) {
  if (!summary) return null;
  const parts = [summary.problems === 1 ? "1 problema" : `${summary.problems} problemas`];
  if (summary.purchases) parts.push(`compras ${formatMoney(summary.purchases)}`);
  return parts.join(" · ");
}
