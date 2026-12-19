import { afterEach, describe, expect, it, vi } from "vitest";
import { githubRequest } from "../src/github";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GitHub API requests", () => {
  it("sends the required User-Agent and authentication headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await githubRequest(
      {
        GITHUB_TOKEN: "test-token",
        GITHUB_REPOSITORY: "dasbap/jeux_RPG"
      },
      "/issues"
    );

    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = new Headers(requestInit.headers);

    expect(result).toEqual({ ok: true });
    expect(headers.get("User-Agent")).toBe("RPG-Manager-MCP");
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("Accept")).toBe("application/vnd.github+json");
  });
});
