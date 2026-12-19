import { encodeGitHubPath, isSafeRepositoryPath, isValidRepository } from "./security";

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
