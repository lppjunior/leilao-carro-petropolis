// Vercel Routing Middleware: exige usuário e senha (HTTP Basic) antes de entregar qualquer arquivo do site,
// inclusive veiculos.json. Configure AUTH_USER e AUTH_PASSWORD nas variáveis de ambiente do projeto na Vercel.
// Sem elas o site fica bloqueado (falha fechada), para não publicar sem senha por engano.
export const config = { matcher: "/:path*" };

const REALM = "Leilao de Veiculos";

// Comparação em tempo constante para não revelar, pelo tempo de resposta, quantos caracteres conferem.
function safeEqual(a, b) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

function readCredentials(header) {
  const [scheme, encoded] = (header ?? "").split(" ");
  if (scheme?.toLowerCase() !== "basic" || !encoded) return null;
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), char => char.charCodeAt(0)));
    const separator = decoded.indexOf(":");
    return separator < 0 ? null : { user: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
  } catch {
    return null;
  }
}

export function checkAuth(request, env) {
  const { AUTH_USER: user, AUTH_PASSWORD: password } = env;
  if (!user || !password) {
    return new Response("Site bloqueado: configure AUTH_USER e AUTH_PASSWORD no projeto da Vercel.", { status: 503 });
  }
  const credentials = readCredentials(request.headers.get("authorization"));
  // Avalia as duas comparações sempre, sem atalho.
  const userOk = safeEqual(credentials?.user ?? "", user);
  const passwordOk = safeEqual(credentials?.password ?? "", password);
  if (credentials && userOk && passwordOk) return undefined; // segue para o arquivo pedido
  return new Response("Autenticação necessária.", {
    status: 401,
    headers: { "WWW-Authenticate": `Basic realm="${REALM}", charset="UTF-8"`, "Cache-Control": "no-store" },
  });
}

// A Vercel chama middleware(request, context); as credenciais vêm sempre das variáveis de ambiente.
export default function middleware(request) {
  return checkAuth(request, process.env);
}
