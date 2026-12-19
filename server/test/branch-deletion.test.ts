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
  it("deletes an unprotected branch with no open pull request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response(null, 204));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).resolves.toEqual({
      repository: "dasbap/jeux_RPG",
      branch: "feat/old-work",
      deleted: true,
      open_pull_requests: 0
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe("DELETE");
  });

  it("deletes from the explicitly selected RPG Manager repository", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response(null, 204));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work", "dasbap/RPG-Manager")).resolves.toMatchObject({
      repository: "dasbap/RPG-Manager",
      branch: "feat/old-work",
      deleted: true
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/repos/dasbap/RPG-Manager");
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

  it("refuses a branch used by an open pull request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/in-progress", protected: false }))
      .mockResolvedValueOnce(response([{ number: 12 }]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/in-progress")).rejects.toThrow("open pull request");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it("checks subsequent pages before deleting a branch", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ number: index + 1 }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ default_branch: "main" }))
      .mockResolvedValueOnce(response({ name: "feat/old-work", protected: false }))
      .mockResolvedValueOnce(response(firstPage))
      .mockResolvedValueOnce(response([{ number: 101 }]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteRepositoryBranch(env, "feat/old-work")).rejects.toThrow("open pull request");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[2][0])).toContain("page=1");
    expect(String(fetchMock.mock.calls[3][0])).toContain("page=2");
  });

});
