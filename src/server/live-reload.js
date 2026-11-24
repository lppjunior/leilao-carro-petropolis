// Recarregamento automático da página durante o desenvolvimento (`npm run dev`).
// O servidor mantém uma conexão SSE aberta com a página; quando o `node --watch`
// reinicia o servidor, a conexão cai e, ao reconectar, a página é recarregada.

const ENDPOINT = "/__dev/reload";

const CLIENT_SCRIPT = `<script>
(() => {
  let connected = false;
  const source = new EventSource("${ENDPOINT}");
  source.onopen = () => {
    if (connected) location.reload();
    connected = true;
  };
})();
</script>`;

function isEnabled() {
  return process.env.LIVE_RELOAD === "1";
}

function handleLiveReload(pathname, response) {
  if (!isEnabled() || pathname !== ENDPOINT) return false;
  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
  });
  response.write("retry: 300\n\n");
  return true;
}

function injectClient(html) {
  if (!isEnabled()) return html;
  const text = html.toString();
  return Buffer.from(text.includes("</body>") ? text.replace("</body>", `${CLIENT_SCRIPT}\n</body>`) : text + CLIENT_SCRIPT);
}

module.exports = { handleLiveReload, injectClient };
