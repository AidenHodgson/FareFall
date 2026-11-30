// Start a GitHub Actions workflow in the Flightwatch repo. Needs the GITHUB_TOKEN
// secret (a fine-grained token limited to this repo with Actions: read and write).
const REPO = "AidenHodgson/Flightwatch";

export async function dispatch(env, workflow, inputs = {}) {
  if (!env.GITHUB_TOKEN) return { ok: false, error: "no token" };
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "flightwatch-worker",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main", inputs }),
  });
  if (r.status === 204) return { ok: true };
  return { ok: false, error: `${r.status} ${(await r.text()).slice(0, 200)}` };
}

// Latest runs of a workflow, newest first: [{status, conclusion, created_at}]
export async function recentRuns(env, workflow, n = 5) {
  if (!env.GITHUB_TOKEN) return null;
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/runs?per_page=${n}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "flightwatch-worker" },
  });
  if (!r.ok) return null;
  return (await r.json()).workflow_runs || [];
}
