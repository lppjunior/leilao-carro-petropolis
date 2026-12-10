const test = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("../src/server/create-server");

async function withServer(deps, run) {
  const server = createServer(deps);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

const stubCollector = (result = { veiculos: [{ lote: 9 }] }) => {
  const calls = { start: 0, options: [] };
  return {
    calls,
    start: async (options = {}) => { calls.start++; calls.options.push(options); return result; },
    status: () => ({ executando: false }),
  };
};

test("GET /api/veiculos lê o JSON local sem coletar", async () => {
  const collector = stubCollector();
  await withServer({ readVehicles: async () => ({ veiculos: [{ lote: 1 }] }), collector }, async base => {
    const response = await fetch(`${base}/api/veiculos`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).veiculos, [{ lote: 1 }]);
    assert.equal(collector.calls.start, 0);
  });
});

test("sem JSON local, a primeira consulta faz a coleta", async () => {
  const collector = stubCollector();
  await withServer({ readVehicles: async () => null, collector }, async base => {
    const response = await fetch(`${base}/api/veiculos`);
    assert.deepEqual((await response.json()).veiculos, [{ lote: 9 }]);
    assert.equal(collector.calls.start, 1);
  });
});

test("POST /api/coleta inicia a coleta; métodos não suportados retornam 405", async () => {
  const collector = stubCollector();
  await withServer({ readVehicles: async () => null, collector }, async base => {
    assert.equal((await fetch(`${base}/api/coleta`, { method: "POST" })).status, 202);
    assert.equal(collector.calls.start, 1);
    assert.equal((await fetch(`${base}/api/coleta`, { method: "DELETE" })).status, 405);
    assert.equal((await fetch(`${base}/`, { method: "POST" })).status, 405);
    assert.equal((await fetch(`${base}/../package.json`)).status, 404);
  });
});

test("falha de leitura responde 502", async () => {
  await withServer({ readVehicles: async () => { throw new Error("quebrado"); }, collector: stubCollector() }, async base => {
    const original = console.error;
    console.error = () => {};
    try {
      assert.equal((await fetch(`${base}/api/veiculos`)).status, 502);
    } finally {
      console.error = original;
    }
  });
});

test("aPartirDoLote é repassado à coleta e valor inválido retorna 400 sem coletar", async () => {
  const collector = stubCollector();
  await withServer({ readVehicles: async () => null, collector }, async base => {
    assert.equal((await fetch(`${base}/api/coleta?aPartirDoLote=100`, { method: "POST" })).status, 202);
    assert.equal((await fetch(`${base}/api/veiculos?aPartirDoLote=7`)).status, 200);
    assert.deepEqual(collector.calls.options, [{ fromLot: 100 }, { fromLot: 7 }]);
    for (const value of ["0", "-3", "abc", "1.5"]) {
      const response = await fetch(`${base}/api/coleta?aPartirDoLote=${value}`, { method: "POST" });
      assert.equal(response.status, 400);
      assert.match((await response.json()).erro, /aPartirDoLote/);
    }
    assert.equal(collector.calls.start, 2);
  });
});
