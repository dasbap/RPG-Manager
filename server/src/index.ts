import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server";
import { authorizationErrorResponse, handleAuthorization, handleGitHubCallback, type AuthEnv } from "./auth";
import type { Env } from "./github";

type WorkerEnv = Env & AuthEnv & {
  MCP_RESOURCE: string;
  ALLOWED_GITHUB_LOGIN: string;
  OAUTH_KV: KVNamespace;
};

async function defaultHandler(request: Request, env: WorkerEnv): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === "/health" && request.method === "GET") {
    return Response.json({ status: "ok", service: "rpg-manager-mcp" }, {
      headers: { "Cache-Control": "no-store" }
    });
  }

  try {
    if (pathname === "/authorize") return await handleAuthorization(request, env);
    if (pathname === "/callback") return await handleGitHubCallback(request, env);
    return new Response("Not found", { status: 404 });
  } catch (error) {
    return authorizationErrorResponse(error);
  }
}

export default new OAuthProvider<WorkerEnv>({
  apiRoute: "/mcp",
  apiHandler: {
    async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
      const oauthContext = ctx as ExecutionContext & {
        props?: { login?: string; githubUserId?: string };
        auth?: { scope: string[] };
      };
      const login = oauthContext.props?.login;
      const githubUserId = oauthContext.props?.githubUserId;
      if (
        !login ||
        !githubUserId ||
        login.toLowerCase() !== env.ALLOWED_GITHUB_LOGIN.toLowerCase() ||
        !oauthContext.auth?.scope.includes("mcp:access")
      ) {
        return new Response("Forbidden", { status: 403 });
      }
      return createMcpHandler(() => createServer(env))(request, env, ctx);
    }
  },
  defaultHandler: { fetch: defaultHandler },
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  scopesSupported: ["mcp:access", "offline_access"],
  requiredScopes: ["mcp:access"],
  resourceMetadata: {
    resource: "https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev/mcp",
    authorization_servers: ["https://rpg-manager-mcp.dasbap-jeux-rpg.workers.dev"]
  },
  clientIdMetadataDocumentEnabled: true
});