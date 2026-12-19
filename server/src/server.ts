import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { encodeBase64, getRepository, githubRequest, readRepositoryFile, type Env } from "./github";
import { encodeGitHubPath, isSafeRepositoryPath, isWritableBranch } from "./security";

type GitHubIssue = {
  number: number;
  title: string;
  state: string;
  html_url: string;
  body: string | null;
  pull_request?: unknown;
  labels?: Array<{ name: string }>;
};

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function requireWritableBranch(branch: string): void {
  if (!isWritableBranch(branch)) {
    throw new Error("Writes are only allowed on a dedicated non-protected branch. main, master, prod and production are forbidden.");
  }
}

export function createServer(env: Env): McpServer {
  const server = new McpServer({
    name: "rpg-manager",
    version: "0.1.0"
  });

  server.registerTool("get_repository_overview", {
    description: "Read repository metadata, default branch and permissions for the configured RPG source repository.",
    inputSchema: {}
  }, async () => {
    const repository = await githubRequest<Record<string, unknown>>(env, "");
    return result({
      repository: getRepository(env),
      name: repository.full_name,
      description: repository.description,
      default_branch: repository.default_branch,
      visibility: repository.visibility,
      permissions: repository.permissions,
      html_url: repository.html_url
    });
  });

  server.registerTool("read_repository_file", {
    description: "Read a UTF-8 file from the configured RPG source repository. Secret files and files over 200 KB are blocked.",
    inputSchema: {
      path: z.string().min(1).max(500),
      ref: z.string().min(1).max(240).optional()
    }
  }, async ({ path, ref }) => result(await readRepositoryFile(env, path, ref)));

  server.registerTool("search_repository_code", {
    description: "Search source code in the configured RPG repository. Returns matching file paths and GitHub URLs.",
    inputSchema: {
      query: z.string().min(2).max(180),
      per_page: z.number().int().min(1).max(20).default(10)
    }
  }, async ({ query, per_page }) => {
    if (/\brepo\s*:/i.test(query)) {
      throw new Error("The repository scope is fixed by server configuration; do not include a repo: qualifier.");
    }
    const parameters = new URLSearchParams({
      q: `${query} repo:${getRepository(env)}`,
      per_page: String(per_page)
    });
    const data = await githubRequest<{ total_count: number; items: Array<Record<string, unknown>> }>(
      env,
      `/search/code?${parameters.toString()}`
    );
    return result({
      total_count: data.total_count,
      items: data.items.map((item) => ({
        name: item.name,
        path: item.path,
        html_url: item.html_url,
        sha: item.sha
      }))
    });
  });

  server.registerTool("list_issues", {
    description: "List issues in the configured RPG repository, excluding pull requests.",
    inputSchema: {
      state: z.enum(["open", "closed", "all"]).default("open"),
      per_page: z.number().int().min(1).max(50).default(20)
    }
  }, async ({ state, per_page }) => {
    const parameters = new URLSearchParams({ state, per_page: String(per_page), sort: "updated", direction: "desc" });
    const issues = await githubRequest<GitHubIssue[]>(env, `/issues?${parameters.toString()}`);
    return result(issues.filter((issue) => !issue.pull_request).map((issue) => ({
      number: issue.number,
      title: issue.title,
      state: issue.state,
      html_url: issue.html_url,
      labels: issue.labels?.map((label) => label.name) ?? []
    })));
  });

  server.registerTool("list_pull_requests", {
    description: "List pull requests in the configured RPG repository.",
    inputSchema: {
      state: z.enum(["open", "closed", "all"]).default("open"),
      per_page: z.number().int().min(1).max(50).default(20)
    }
  }, async ({ state, per_page }) => {
    const parameters = new URLSearchParams({ state, per_page: String(per_page), sort: "updated", direction: "desc" });
    const pulls = await githubRequest<Array<Record<string, unknown>>>(env, `/pulls?${parameters.toString()}`);
    return result(pulls.map((pull) => ({
      number: pull.number,
      title: pull.title,
      state: pull.state,
      draft: pull.draft,
      head: (pull.head as Record<string, unknown> | undefined)?.ref,
      base: (pull.base as Record<string, unknown> | undefined)?.ref,
      html_url: pull.html_url
    })));
  });

  server.registerTool("get_pull_request", {
    description: "Read pull request metadata and changed file summaries, including patches when available.",
    inputSchema: {
      number: z.number().int().positive()
    }
  }, async ({ number }) => {
    const [pull, files] = await Promise.all([
      githubRequest<Record<string, unknown>>(env, `/pulls/${number}`),
      githubRequest<Array<Record<string, unknown>>>(env, `/pulls/${number}/files?per_page=100`)
    ]);
    return result({
      number: pull.number,
      title: pull.title,
      body: pull.body,
      state: pull.state,
      draft: pull.draft,
      merged: pull.merged,
      head: (pull.head as Record<string, unknown> | undefined)?.ref,
      base: (pull.base as Record<string, unknown> | undefined)?.ref,
      html_url: pull.html_url,
      changed_files: files.map((file) => ({
        filename: file.filename,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        changes: file.changes,
        patch: typeof file.patch === "string" ? file.patch.slice(0, 12000) : undefined
      }))
    });
  });

  server.registerTool("create_issue", {
    description: "Create an issue in the configured RPG repository.",
    inputSchema: {
      title: z.string().min(3).max(200),
      body: z.string().max(60000),
      labels: z.array(z.string().min(1).max(50)).max(10).default([])
    }
  }, async ({ title, body, labels }) => {
    const issue = await githubRequest<Record<string, unknown>>(env, "/issues", {
      method: "POST",
      body: JSON.stringify({ title, body, labels })
    });
    return result({ number: issue.number, title: issue.title, html_url: issue.html_url });
  });

  server.registerTool("create_branch", {
    description: "Create a dedicated branch from an existing branch. Protected branch names cannot be created or overwritten.",
    inputSchema: {
      branch: z.string().min(3).max(240),
      base_ref: z.string().min(1).max(240)
    }
  }, async ({ branch, base_ref }) => {
    requireWritableBranch(branch);
    const base = await githubRequest<{ object: { sha: string } }>(
      env,
      `/git/ref/heads/${encodeGitHubPath(base_ref)}`
    );
    const created = await githubRequest<{ ref: string; object: { sha: string } }>(env, "/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: base.object.sha })
    });
    return result({ branch: created.ref, sha: created.object.sha, base_ref });
  });

  server.registerTool("commit_repository_file", {
    description: "Create or update a UTF-8 file on a dedicated branch. Protected branches and secret-file paths are blocked.",
    inputSchema: {
      path: z.string().min(1).max(500),
      content: z.string().max(200000),
      branch: z.string().min(3).max(240),
      commit_message: z.string().min(5).max(200),
      sha: z.string().regex(/^[a-f0-9]{40}$/i).optional()
    }
  }, async ({ path, content, branch, commit_message, sha }) => {
    requireWritableBranch(branch);
    if (!isSafeRepositoryPath(path)) {
      throw new Error("Repository path is invalid or points to a protected secret file.");
    }
    const response = await githubRequest<{ commit: { sha: string }; content: { sha: string; path: string } }>(
      env,
      `/contents/${encodeGitHubPath(path)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          message: commit_message,
          content: encodeBase64(content),
          branch,
          ...(sha ? { sha } : {})
        })
      }
    );
    return result({
      path: response.content.path,
      content_sha: response.content.sha,
      commit_sha: response.commit.sha,
      branch
    });
  });

  server.registerTool("create_pull_request", {
    description: "Open a pull request from a dedicated branch. Does not merge the pull request.",
    inputSchema: {
      title: z.string().min(3).max(200),
      body: z.string().max(60000),
      head: z.string().min(3).max(240),
      base: z.string().min(1).max(240),
      draft: z.boolean().default(false)
    }
  }, async ({ title, body, head, base, draft }) => {
    requireWritableBranch(head);
    const pull = await githubRequest<Record<string, unknown>>(env, "/pulls", {
      method: "POST",
      body: JSON.stringify({ title, body, head, base, draft })
    });
    return result({ number: pull.number, title: pull.title, html_url: pull.html_url, draft: pull.draft });
  });

  server.registerTool("list_workflow_runs", {
    description: "List recent GitHub Actions runs for an approved workflow. Vercel workflows are intentionally excluded.",
    inputSchema: {
      workflow: z.enum(["lint.yml", "tests.yml", "package.yml", "client-windows.yml", "deploy-cloudflare.yml"]),
      per_page: z.number().int().min(1).max(20).default(10)
    }
  }, async ({ workflow, per_page }) => {
    const parameters = new URLSearchParams({ per_page: String(per_page) });
    const workflowEnv = workflow === "deploy-cloudflare.yml"
      ? { ...env, GITHUB_REPOSITORY: "dasbap/RPG-Manager" }
      : env;
    const data = await githubRequest<{ workflow_runs: Array<Record<string, unknown>> }>(
      workflowEnv,
      `/actions/workflows/${workflow}/runs?${parameters.toString()}`
    );
    return result(data.workflow_runs.map((run) => ({
      id: run.id,
      name: run.name,
      status: run.status,
      conclusion: run.conclusion,
      head_branch: run.head_branch,
      head_sha: run.head_sha,
      html_url: run.html_url,
      created_at: run.created_at,
      updated_at: run.updated_at
    })));
  });

  server.registerTool("dispatch_lint_workflow", {
    description: "Run the repository lint.yml workflow on a branch. This does not deploy or contact Vercel.",
    inputSchema: {
      ref: z.string().min(1).max(240)
    }
  }, async ({ ref }) => {
    await githubRequest(env, "/actions/workflows/lint.yml/dispatches", {
      method: "POST",
      body: JSON.stringify({ ref })
    });
    return result({ dispatched: true, workflow: "lint.yml", ref });
  });

  server.registerTool("deploy_cloudflare", {
    description: "Deploy the production RPG Manager MCP Worker to Cloudflare. Runs the deploy-cloudflare.yml workflow on main only. Requires explicit confirm: true.",
    inputSchema: {
      confirm: z.literal(true)
    }
  }, async () => {
    const deploymentEnv = { ...env, GITHUB_REPOSITORY: "dasbap/RPG-Manager" };
    const workflow = await githubRequest<{ state: string }>(deploymentEnv, "/actions/workflows/deploy-cloudflare.yml");
    if (workflow.state !== "active") {
      throw new Error("The Cloudflare deployment workflow is not active in dasbap/RPG-Manager.");
    }
    await githubRequest(deploymentEnv, "/actions/workflows/deploy-cloudflare.yml/dispatches", {
      method: "POST",
      body: JSON.stringify({ ref: "main" })
    });
    return result({
      dispatched: true,
      workflow: "deploy-cloudflare.yml",
      ref: "main",
      target: "Cloudflare production Worker",
      status: "queued"
    });
  });

  return server;
}
