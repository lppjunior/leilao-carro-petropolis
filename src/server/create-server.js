const http = require("node:http");
const { readVehicles, createCollector } = require("../data/vehicle-repository");
const { sendText } = require("./http");
const { serveStatic } = require("./static-files");
const { handleLiveReload } = require("./live-reload");
const apiRoutes = require("./routes/vehicles");

function matchRoute(routes, method, pathname) {
  let pathMatched = false;
  for (const route of routes) {
    const match = route.pattern.exec(pathname);
    if (!match) continue;
    pathMatched = true;
    if (route.method === method) return { handler: route.handler, params: match.groups ?? {} };
  }
  return pathMatched ? { notAllowed: true } : null;
}

function createServer({ readVehicles: read = readVehicles, collector = createCollector() } = {}) {
  const deps = { readVehicles: read, collector };
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const route = matchRoute(apiRoutes, request.method, url.pathname);
    if (route?.notAllowed) {
      sendText(response, 405, "Método não permitido");
      return;
    }
    if (route) {
      await route.handler({ request, response, url, params: route.params, deps });
      return;
    }
    if (request.method !== "GET") {
      sendText(response, 405, "Método não permitido");
      return;
    }
    if (handleLiveReload(url.pathname, response)) return;
    if (!(await serveStatic(url.pathname, response))) sendText(response, 404, "Página não encontrada");
  });
}

module.exports = { createServer };
