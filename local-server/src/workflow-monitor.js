const terminalStatuses = new Set(["completed"]);

export function parseWorkflowRunUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("URL de workflow invalide.");
  }
  if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username || url.password || url.search || url.hash) {
    throw new Error("Seules les URL GitHub Actions HTTPS sont autorisées.");
  }
  const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/actions\/runs\/(\d+)\/?$/);
  if (!match) throw new Error("URL attendue : https://github.com/{owner}/{repo}/actions/runs/{run_id}.");
  return { owner: match[1], repository: match[2], run_id: match[3] };
}

export async function getWorkflowRunStatus(value, { fetchImpl = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  const { owner, repository, run_id } = parseWorkflowRunUrl(value);
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "rpg-manager-local-mcp"
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchImpl(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/actions/runs/${run_id}`, {
    headers,
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw new Error(`GitHub API : ${response.status} ${response.statusText}.`);
  }
  const run = await response.json();
  return {
    workflow_id: String(run.id),
    workflow_url: run.html_url || value,
    name: run.name || null,
    status: run.status || "unknown",
    conclusion: run.conclusion || null,
    created_at: run.created_at || null,
    updated_at: run.updated_at || null,
    run_started_at: run.run_started_at || null
  };
}

export async function waitForWorkflowRun(value, { timeoutSeconds = 60, pollIntervalMs = 5000, fetchStatus = getWorkflowRunStatus, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 300) {
    throw new Error("Le timeout doit être compris entre 1 et 300 secondes.");
  }
  const deadline = now() + timeoutSeconds * 1000;
  let current = await fetchStatus(value);
  while (!terminalStatuses.has(current.status)) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(pollIntervalMs, remaining));
    current = await fetchStatus(value);
  }
  const timedOut = !terminalStatuses.has(current.status);
  return {
    ...current,
    timed_out: timedOut,
    workflow_cancelled: false,
    can_resume: timedOut,
    message: timedOut
      ? "Délai d'attente atteint. Le workflow continue ; rappelez wait_workflow avec la même URL pour reprendre le suivi."
      : "Le workflow est terminé."
  };
}
