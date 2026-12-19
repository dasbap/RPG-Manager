import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteRepositoryBranch } from "../src/github";

afterEach(() => {
  vi.unstubAllGlobals();
});

const env = {
  GITHUB_TOKEN: "test-token",
  GITHUB_REPOSITORY: "dasbap/jeux_RPG"
};

function response(value: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

describe("deleteRepositoryBranch", () => {
  it("deletes an unprotected branch with no associated pull request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response(null, 204));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).resolves.toMatchObject({
      repository: "dasbap/jeux_RPG",
      branch: "feat/old-work",
      deleted: true,
      open_pull_requests: 0,
      closed_pull_requests: 0,
      merged_pull_requests: 0
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[2][0])).toContain("state=all");
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe("DELETE");
  });

  it("deletes a branch whose associated pull request was merged", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([{ number: 9, state: "closed", merged_at: "2026-12-19T22:49:18Z" }]))
      .mockResolvedValueOnce(response(null, 204));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).resolves.toMatchObject({
      deleted: true,
      closed_pull_requests: 1,
      merged_pull_requests: 1,
      closed_unmerged_pull_requests: 0
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("refuses a branch linked to a closed unmerged pull request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([{ number: 10, state: "closed", merged_at: null }]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).rejects.toThrow("closed, unmerged");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("refuses a branch linked to an open pull request even if another was merged", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([
        { number: 9, state: "closed", merged_at: "2026-12-19T22:49:18Z" },
        { number: 11, state: "open", merged_at: null }
      ]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).rejects.toThrow("open pull request");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("deletes from the explicitly selected RPG Manager repository", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith("/repos/dasbap/RPG-Manager")) return Promise.resolve(response({ default_branch: "main" }));
      if (String(url).includes("/branches/")) return Promise.resolve(response({ name: "feat/old-work", protected: false }));
      if (String(url).includes("/pulls?")) return Promise.resolve(response([]));
      return Promise.resolve(response(null, 204));
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work", "dasbap/RPG-Manager")).resolves.toMatchObject({
      repository: "dasbap/RPG-Manager",
      deleted: true
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/repos/dasbap/RPG-Manager");
  });

  it("refuses a configured repository outside the allowlist", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch({
      GITHUB_TOKEN: "test-token",
      GITHUB_REPOSITORY: "octocat/other"
    }, "feat/old-work")).rejects.toThrow("not allowed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses repositories outside the allowed targets", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work", "octocat/other")).rejects.toThrow("not allowed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses the repository default branch", async () => {
    await expect(deleteRepositoryBranch(env, "main")).rejects.toThrow("invalid or protected");
  });

  it("refuses the configured default branch", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ default_branch: "release" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "release")).rejects.toThrow("default branch");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses a GitHub-protected branch", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/protected", protected: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/protected")).rejects.toThrow("Protected branches");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
