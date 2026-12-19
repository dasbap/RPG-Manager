import { AuthorizationError } from "@cloudflare/workers-oauth-provider";

type ParsedAuthRequest = { scope: string[] };

type OAuthApi = {
  parseAuthRequest(request: Request): Promise<ParsedAuthRequest>;
  describeConsent(request: ParsedAuthRequest): Promise<{ clientName: string; clientDomain?: string; redirectHost: string; redirectIsLoopback: boolean; scope: string[] }>;
  beginConsent(request: ParsedAuthRequest): Promise<{ handle: string; headers: Headers }>;
  approveConsent(request: Request, handle: string, options?: { scope?: string[] }): Promise<{ request: ParsedAuthRequest; headers: Headers }>;
  denyConsent(request: Request, handle: string): Promise<{ headers: Headers }>;
  beginUpstream(request: ParsedAuthRequest, options: { data: { verifier: string; scopes: string[] }; headers: Headers }): Promise<{ state: string; headers: Headers }>;
  finishUpstream<T>(request: Request): Promise<{ request: ParsedAuthRequest; data: T; headers: Headers }>;
  completeAuthorization(input: { request: ParsedAuthRequest; userId: string; metadata: Record<string, never>; scope: string[]; props: { login: string; githubUserId: string } }): Promise<{ redirectTo: string }>;
};

export interface AuthEnv {
  OAUTH_PROVIDER: OAuthApi;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  ALLOWED_GITHUB_LOGIN: string;
}

type ConsentDetails = Awaited<ReturnType<OAuthApi["describeConsent"]>>;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function htmlResponse(body: string, headers: Headers): Response {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(body, { headers });
}

function renderConsent(details: ConsentDetails, handle: string): string {
  const scopes = details.scope.map((scope) => `<label><input type="checkbox" name="scope" value="${escapeHtml(scope)}" checked> ${escapeHtml(scope)}</label>`).join("");
  const domain = details.clientDomain ? `<p>Domaine de l’application : <strong>${escapeHtml(details.clientDomain)}</strong></p>` : "<p>Le nom de cette application n’est pas vérifié par un domaine éditeur.</p>";
  const loopback = details.redirectIsLoopback ? "<p>Le jeton sera envoyé à une application locale sur cet appareil.</p>" : "";
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autoriser RPG Manager</title><body><main><h1>Autoriser l'accès à RPG Manager ?</h1><p>Application : <strong>${escapeHtml(details.clientName)}</strong></p>${domain}<p>Destination des jetons : <strong>${escapeHtml(details.redirectHost)}</strong></p>${loopback}<form method="post"><input type="hidden" name="handle" value="${escapeHtml(handle)}">${scopes}<p><button name="decision" value="approve">Continuer avec GitHub</button><button name="decision" value="deny">Refuser</button></p></form></main></body></html>`;
}

async function createPkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function handleAuthorization(request: Request, env: AuthEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  if (request.method === "GET") {
    const authRequest = await oauth.parseAuthRequest(request);
    const details = await oauth.describeConsent(authRequest);
    const consent = await oauth.beginConsent(authRequest);
    return htmlResponse(renderConsent(details, consent.handle), consent.headers);
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
  }

  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");
  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }

  const selectedScopes = form.getAll("scope").map(String);
  const approved = await oauth.approveConsent(request, handle, { scope: selectedScopes });
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const upstream = await oauth.beginUpstream(approved.request, {
    data: { verifier },
    headers: approved.headers
  });

  const github = new URL("https://github.com/login/oauth/authorize");
  github.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  github.searchParams.set("redirect_uri", new URL("/callback", request.url).toString());
  github.searchParams.set("scope", "read:user");
  github.searchParams.set("state", upstream.state);
  github.searchParams.set("code_challenge", await createPkceChallenge(verifier));
  github.searchParams.set("code_challenge_method", "S256");
  upstream.headers.set("Location", github.toString());
  return new Response(null, { status: 302, headers: upstream.headers });
}

export async function handleGitHubCallback(request: Request, env: AuthEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const { request: original, data, headers } = await oauth.finishUpstream<{ verifier: string }>(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (url.searchParams.has("error") || !code) {
    return new Response("Connexion GitHub refusée ou incomplète.", { status: 400, headers });
  }

  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      code_verifier: data.verifier,
      redirect_uri: new URL("/callback", request.url).toString()
    })
  });
  const tokenPayload = await tokenResponse.json() as { access_token?: string; error?: string };
  if (!tokenResponse.ok || !tokenPayload.access_token) {
    return new Response("Échec de l'échange du code GitHub.", { status: 502, headers });
  }

  const userResponse = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "RPG-Manager-MCP"
    }
  });
  const user = await userResponse.json() as { id?: number; login?: string };
  if (!userResponse.ok || typeof user.id !== "number" || typeof user.login !== "string") {
    return new Response("Impossible de vérifier le compte GitHub.", { status: 502, headers });
  }

  if (user.login.toLowerCase() !== env.ALLOWED_GITHUB_LOGIN.toLowerCase()) {
    return new Response("Ce compte GitHub n'est pas autorisé.", { status: 403, headers });
  }

  const { redirectTo } = await oauth.completeAuthorization({
    request: original,
    userId: String(user.id),
    metadata: {},
    scope: original.scope,
    props: { login: user.login, githubUserId: String(user.id) }
  });
  headers.set("Location", redirectTo);
  return new Response(null, { status: 302, headers });
}

export function authorizationErrorResponse(error: unknown): Response {
  if (error instanceof AuthorizationError) {
    if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
    return new Response(error.description, { status: 400 });
  }
  throw error;
}
