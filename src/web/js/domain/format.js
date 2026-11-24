const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = value => (value === null || value === undefined ? "—" : currency.format(value));

export function formatYears({ anoFabricacao, anoModelo }) {
  if (!anoModelo) return "—";
  return anoFabricacao && anoFabricacao !== anoModelo ? `${anoFabricacao}/${anoModelo}` : String(anoModelo);
}

// "2026-12-07 09:30" ou ISO → "07/12/2026 09:30"
export function formatDateTime(value) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (!match) return value;
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  }
  const [, year, month, day, hour, minute] = match;
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

// Diferença percentual em relação à FIPE: -92.7 → "-93%", 4.2 → "+4%".
export function formatFipeDifference(difference) {
  if (difference === null || difference === undefined) return "—";
  const rounded = Math.round(difference) || 0;
  return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("pt-BR")}%`;
}

export const formatBids =count => (count === 1 ? "1 lance" : `${count} lances`);
