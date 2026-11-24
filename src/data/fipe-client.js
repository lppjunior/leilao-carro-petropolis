const { readFile, writeFile, rename } = require("node:fs/promises");
const path = require("node:path");
const { FIPE_API_URL, FIPE_CACHE_FILE, FIPE_CACHE_DAYS, FIPE_DELAY_MS, FIPE_TOKEN } = require("../config");

const MAX_THROTTLE_RETRIES = 6;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class FipeLimitError extends Error {}

// Respostas guardadas em disco por caminho da API: a FIPE muda uma vez por mês e o
// serviço público limita as consultas por dia, então nada é consultado duas vezes.
async function loadCache(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function createFipeClient({
  baseUrl = FIPE_API_URL, cacheFile = FIPE_CACHE_FILE, cacheDays = FIPE_CACHE_DAYS,
  delayMs = FIPE_DELAY_MS, token = FIPE_TOKEN, fetchImpl = fetch,
} = {}) {
  let cache = null;
  let dirty = 0;
  let requests = 0;
  const maxAge = cacheDays * 86400000;

  async function save() {
    if (!dirty || !cacheFile) return;
    const temp = `${cacheFile}.tmp`;
    await writeFile(temp, JSON.stringify(cache), "utf8");
    await rename(temp, cacheFile);
    dirty = 0;
  }

  async function request(apiPath) {
    const headers = { accept: "application/json" };
    if (token) headers["X-Subscription-Token"] = token;
    for (let attempt = 0; ; attempt++) {
      await sleep(delayMs);
      requests++;
      const response = await fetchImpl(`${baseUrl}${apiPath}`, { headers, signal: AbortSignal.timeout(30000) });
      if (response.status === 404) return null;
      if (response.status === 429) {
        if (response.headers.get("x-ratelimit-remaining") === "0" || attempt >= MAX_THROTTLE_RETRIES) {
          throw new FipeLimitError("Limite diário de consultas da API FIPE atingido; tente novamente mais tarde.");
        }
        const header = response.headers.get("retry-after") ?? response.headers.get("x-throttle-delay");
        const wait = header !== null && header !== undefined && Number.isFinite(Number(header)) ? Number(header) : 10;
        await sleep(Math.min(Math.max(wait, 0), 120) * 1000);
        continue;
      }
      if (!response.ok) throw new Error(`API FIPE: HTTP ${response.status} em ${apiPath}`);
      return response.json();
    }
  }

  return {
    async get(apiPath) {
      cache ??= cacheFile ? await loadCache(cacheFile) : {};
      const hit = cache[apiPath];
      if (hit && Date.now() - hit.t < maxAge) return hit.v;
      const value = await request(apiPath);
      cache[apiPath] = { t: Date.now(), v: value };
      if (++dirty >= 20) await save();
      return value;
    },
    save,
    get requests() {
      return requests;
    },
  };
}

module.exports = { createFipeClient, FipeLimitError };
