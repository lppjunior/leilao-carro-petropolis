const { SITE_URL } = require("../config");

const HEADERS = {
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36",
};
const RETRIES = 3;
const TIMEOUT_MS = 30000;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fetchHtml(pathOrUrl, { retries = RETRIES } = {}) {
  const url = new URL(pathOrUrl, SITE_URL).href;
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status} em ${url}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(1000 * attempt);
    }
  }
  throw lastError;
}

module.exports = { fetchHtml };
