// Extrai dados das páginas HTML do site da leiloeira.

// Listagem: "Página 1 de 26", os links dos lotes ("/oferta/leilao/veiculos/motos/2418/id-3990/lote") e o
// número de cada lote (`<div id="lote2418">` ... `<div class="lote-numero">605</div>`), sem abrir a página do lote.
function parseListing(html) {
  const pages = /Página\s+\d+\s+de\s+(\d+)/i.exec(html);
  const lotPaths = new Set();
  for (const match of html.matchAll(/href="(\/oferta\/leilao\/[^"#?]+\/lote)"/g)) lotPaths.add(match[1]);
  // O número só vale se estiver dentro do mesmo bloco do lote (antes do próximo `id="lote..."`).
  const numbersById = new Map();
  for (const match of html.matchAll(/id="lote(\d+)"(?:(?!id="lote\d)[\s\S])*?class="lote-numero">\s*(\d+)\s*</g)) {
    numbersById.set(match[1], Number(match[2]));
  }
  const lotNumbers = {};
  for (const path of lotPaths) {
    const number = numbersById.get(/\/(\d+)\/id-\d+\/lote$/.exec(path)?.[1]);
    if (number !== undefined) lotNumbers[path] = number;
  }
  return { totalPages: pages ? Number(pages[1]) : 1, lotPaths: [...lotPaths], lotNumbers };
}

// Lê o objeto literal atribuído a `var <name> = {...};` respeitando strings JSON.
function extractJsonVar(html, name) {
  const start = new RegExp(`var\\s+${name}\\s*=\\s*\\{`).exec(html);
  if (!start) return null;
  const begin = start.index + start[0].length - 1;
  let depth = 0;
  let inString = false;
  for (let i = begin; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return JSON.parse(html.slice(begin, i + 1));
  }
  return null;
}

// Página do lote: JSON do lote/leilão embutido e as fotos do bem.
function parseLotPage(html) {
  const lot = extractJsonVar(html, "lote");
  if (!lot) throw new Error("Dados do lote não encontrados na página");
  const auction = extractJsonVar(html, "leilao");
  // Mantém só as fotos do mesmo bem da primeira imagem (ignora eventuais lotes relacionados).
  const photos = new Set();
  const photoPattern = /https:\/\/static\.suporteleiloes\.com\.br\/[^"'()\s]+\/bens\/(\d+)\/arquivos\/[^"'()\s]+\.(?:jpe?g|png|webp)/gi;
  let assetId = null;
  for (const match of html.matchAll(photoPattern)) {
    assetId ??= match[1];
    if (match[1] === assetId) photos.add(match[0]);
  }
  return { lot, auction, photos: [...photos] };
}

module.exports = { parseListing, parseLotPage, extractJsonVar };
