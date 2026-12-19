import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server";
import { matchesBearerToken } from "./security";
import type { Env } from "./github";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse({ status: "ok", service: "rpg-manager-mcp" });
    }

    if (url.pathname !== "/mcp") {
      return jsonResponse({ error: "Not found" }, 404);
    }

    if (!["GET", "POST", "DELETE"].includes(request.method)) {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    if (!matchesBearerToken(request.headers.get("Authorization"), env.MCP_ACCESS_TOKEN)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) {
      return jsonResponse({ error: "Server configuration is incomplete" }, 503);
    }

    return createMcpHandler(() => createServer(env))(request, env, ctx);
  }
};
