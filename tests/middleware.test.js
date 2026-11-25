const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ENV = { AUTH_USER: "luiz", AUTH_PASSWORD: "s3nh@:çã" };
const loadMiddleware = () => import(pathToFileURL(path.join(__dirname, "..", "middleware.js")).href).then(m => m.checkAuth);
const basic = (user, password) => `Basic ${Buffer.from(`${user}:${password}`, "utf8").toString("base64")}`;
const request = authorization => new Request("https://exemplo.vercel.app/veiculos.json", authorization ? { headers: { authorization } } : {});

test("middleware: libera com usuário e senha corretos (inclusive senha com ':' e acentos)", async () => {
  const checkAuth = await loadMiddleware();
  assert.equal(checkAuth(request(basic("luiz", "s3nh@:çã")), ENV), undefined);
});

test("middleware: pede senha sem credenciais ou com credenciais erradas", async () => {
  const checkAuth = await loadMiddleware();
  for (const header of [undefined, basic("luiz", "errada"), basic("outro", "s3nh@:çã"), "Bearer x", "Basic !!!"]) {
    const response = checkAuth(request(header), ENV);
    assert.equal(response.status, 401, String(header));
    assert.match(response.headers.get("www-authenticate"), /^Basic realm=/);
  }
});

test("middleware: sem AUTH_USER/AUTH_PASSWORD o site fica bloqueado", async () => {
  const checkAuth = await loadMiddleware();
  assert.equal(checkAuth(request(basic("", "")), {}).status, 503);
  assert.equal(checkAuth(request(basic("luiz", "")), { AUTH_USER: "luiz" }).status, 503);
});

test("middleware padrão usa process.env e ignora o contexto passado pela Vercel", async () => {
  const { default: middleware } = await import(pathToFileURL(path.join(__dirname, "..", "middleware.js")).href);
  const saved = { user: process.env.AUTH_USER, password: process.env.AUTH_PASSWORD };
  Object.assign(process.env, ENV);
  try {
    assert.equal(middleware(request(basic("luiz", "s3nh@:çã")), { waitUntil() {} }), undefined);
  } finally {
    for (const [key, value] of [["AUTH_USER", saved.user], ["AUTH_PASSWORD", saved.password]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
