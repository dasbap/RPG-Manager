import { encodeGitHubPath, isSafeRepositoryPath, isValidRepository, isWritableBranch } from "./security";

export interface Env {
  GITHUB_TOKEN: string;
  GITHUB_REPOSITORY: string;
}

export class GitHubApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "GitHubApiError";
  }
}

export function getRepository(env: Env): string {
  const repository = env.GITHUB_REPOSITORY || "dasbap/jeux_RPG";
  if (!isValidRepository(repository)) {
    throw new Error("GITHUB_REPOSITORY is invalid.");
  }
  return repository;
}

export async function githubRequest<T = unknown>(
  env: Env,
  endpoint: string,
  init: RequestInit = {}
): Promise<T> {
  if (!env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is not configured.");
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", headers.get("Accept") ?? "application/vnd.github+json");
  headers.set("Authorization", `Bearer ${env.GITHUB_TOKEN}`);
  headers.set("User-Agent", "RPG-Manager-MCP");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  headers.set("Content-Type", headers.get("Content-Type") ?? "application/json");

  const response = await fetch(`https://api.github.com/repos/${getRepository(env)}${endpoint}`, {
    ...init,
    headers
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const raw = await response.text();
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { message: raw.slice(0, 300) };
  }

  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "message" in payload
      ? String(payload.message)
      : "GitHub API request failed.";
    throw new GitHubApiError(message.slice(0, 500), response.status);
  }

  return payload as T;
}

export async function readRepositoryFile(env: Env, path: string, ref?: string): Promise<{ path: string; sha: string; content: string; size: number }> {
  if (!isSafeRepositoryPath(path)) {
    throw new Error("Repository path is invalid or points to a protected secret file.");
  }

  const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
  const result = await githubRequest<{
    type: string;
    encoding: string;
    content: string;
    sha: string;
    size: number;
  }>(env, `/contents/${encodeGitHubPath(path)}${query}`);

  if (result.type !== "file" || result.size > 200_000) {
    throw new Error("The requested path is not a readable file or exceeds the 200 KB limit.");
  }

  const content = result.encoding === "base64"
    ? new TextDecoder().decode(Uint8Array.from(atob(result.content.replace(/\s/g, "")), (character) => character.charCodeAt(0)))
    : result.content;

  return { path, sha: result.sha, content, size: result.size };
}

export function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 8192, bytes.length)));
  }
  return btoa(binary);
}


export async function deleteRepositoryBranch(env: Env, branch: string, repository = getRepository(env)): Promise<{ repository: string; branch: string; deleted: true; open_pull_requests: 0; closed_pull_requests: number; merged_pull_requests: number; closed_unmerged_pull_requests: number }> {
  const allowedRepositories = new Set(["dasbap/RPG-Manager", "dasbap/jeux_RPG"]);
  if (!allowedRepositories.has(repository)) {
    throw new Error("The requested repository is not allowed for branch deletion.");
  }
  const targetEnv = { ...env, GITHUB_REPOSITORY: repository };
  if (!isWritableBranch(branch)) {
    throw new Error("The requested branch name is invalid or protected.");
  }

  const [owner] = repository.split("/");
  const metadata = await githubRequest<{ default_branch: string }>(targetEnv, "");
  if (branch.toLowerCase() === metadata.default_branch.toLowerCase()) {
    throw new Error("The repository default branch cannot be deleted.");
  }

  const encodedBranch = encodeGitHubPath(branch);
  const branchInfo = await githubRequest<{ name: string; protected: boolean }>(
    targetEnv,
    `/branches/${encodeURIComponent(branch)}`
  );
  if (branchInfo.protected) {
    throw new Error("Protected branches cannot be deleted.");
  }

  const pullRequests: Array<{ number: number; state: string; merged_at: string | null }> = [];
  for (let page = 1; page <= 10; page += 1) {
    const parameters = new URLSearchParams({
      state: "all",
      head: `${owner}:${branch}`,
      per_page: "100",
      page: String(page)
    });
    const pagePullRequests = await githubRequest<Array<{ number: number; state: string; merged_at: string | null }>>(
      targetEnv,
      `/pulls?${parameters.toString()}`
    );
    pullRequests.push(...pagePullRequests);
    if (pagePullRequests.length < 100) break;
    if (page === 10) {
      throw new Error("Too many pull requests are associated with this branch to verify safely.");
    }
  }

  const openPullRequests = pullRequests.filter((pull) => pull.state === "open");
  const closedPullRequests = pullRequests.filter((pull) => pull.state === "closed");
  const mergedPullRequests = closedPullRequests.filter((pull) => pull.merged_at !== null);
  const closedUnmergedPullRequests = closedPullRequests.filter((pull) => pull.merged_at === null);

  if (openPullRequests.length > 0) {
    throw new Error("A branch linked to an open pull request cannot be deleted.");
  }
  if (closedUnmergedPullRequests.length > 0) {
    throw new Error("A branch linked to a closed, unmerged pull request requires manual review and cannot be deleted.");
  }

  await githubRequest<void>(targetEnv, `/git/refs/heads/${encodedBranch}`, { method: "DELETE" });
  return {
    repository,
    branch,
    deleted: true,
    open_pull_requests: 0,
    closed_pull_requests: closedPullRequests.length,
    merged_pull_requests: mergedPullRequests.length,
    closed_unmerged_pull_requests: 0
  };
}
