export function normalize(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().trim();
}
