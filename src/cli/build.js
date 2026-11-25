// Gera em dist/ a versão estática (HTML + JS) para publicar na Vercel ou em qualquer hospedagem de arquivos.
// Os dados vêm de data/veiculos.json; para atualizá-los, rode `npm run coletar` e publique de novo.
const { cp, mkdir, readFile, rm, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { build } = require("esbuild");
const { VEHICLES_FILE, WEB_ROOT } = require("../config");

const ROOT_DIR = path.join(__dirname, "..", "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const SCRIPT_TAG = '<script type="module" src="/js/main.js"></script>';

function replaceOnce(text, search, replacement) {
  if (!text.includes(search)) throw new Error(`Trecho não encontrado em index.html: ${search}`);
  return text.replace(search, replacement);
}

async function main() {
  let vehicles;
  try {
    vehicles = await readFile(VEHICLES_FILE, "utf8");
    JSON.parse(vehicles);
  } catch (error) {
    throw new Error(`Não foi possível ler ${path.relative(ROOT_DIR, VEHICLES_FILE)}. Rode "npm run coletar" antes. (${error.message})`);
  }

  await rm(DIST_DIR, { recursive: true, force: true });
  await mkdir(DIST_DIR, { recursive: true });

  await build({
    entryPoints: { "js/app": path.join(WEB_ROOT, "js", "main.js"), "styles/style": path.join(WEB_ROOT, "styles", "style.css") },
    outdir: DIST_DIR,
    bundle: true, minify: true, format: "esm", target: "es2022", logLevel: "warning",
  });
  await cp(path.join(WEB_ROOT, "favicon.svg"), path.join(DIST_DIR, "favicon.svg"));
  await writeFile(path.join(DIST_DIR, "veiculos.json"), vehicles);

  // O meta "app-mode" faz a página ler veiculos.json e esconder "Atualizar do site" (não há servidor para coletar).
  let html = await readFile(path.join(WEB_ROOT, "index.html"), "utf8");
  html = replaceOnce(html, SCRIPT_TAG, '<meta name="app-mode" content="static">\n  <script type="module" src="/js/app.js"></script>');
  await writeFile(path.join(DIST_DIR, "index.html"), html);

  console.log(`Versão estática gerada em ${path.relative(process.cwd(), DIST_DIR) || "."}/`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
