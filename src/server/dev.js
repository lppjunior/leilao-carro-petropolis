// Modo de desenvolvimento: reinicia o servidor a cada alteração em `src/`,
// recarrega a página automaticamente e abre o navegador uma única vez.
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const { PORT } = require("../config");

const ROOT_DIR = path.join(__dirname, "..", "..");
const URL = `http://localhost:${PORT}`;

const server = spawn(process.execPath, ["--watch-path=src", "src/server/index.js"], {
  cwd: ROOT_DIR,
  stdio: "inherit",
  env: { ...process.env, LIVE_RELOAD: "1" },
});
server.on("exit", code => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));

function openBrowser(url) {
  const [command, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin" ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {
    console.log(`Não foi possível abrir o navegador; acesse ${url}`);
  }).unref();
}

function waitForServer(attempts = 50) {
  http.get(URL, response => {
    response.resume();
    openBrowser(URL);
  }).on("error", () => {
    if (attempts > 0) setTimeout(() => waitForServer(attempts - 1), 200);
    else console.log(`O servidor não respondeu; acesse ${URL} quando estiver pronto.`);
  });
}

waitForServer();
