// Trigger an exact, CI-tested commit and wait for Render's deploy, not merely
// the old instance's health endpoint. Do not log provider responses or tokens.
import { pathToFileURL } from "node:url";

export async function deployRender({
  apiKey,
  serviceId,
  sha,
  fetcher = fetch,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxPolls = 100,
}) {
  if (
    !apiKey ||
    !/^srv-[a-zA-Z0-9]+$/.test(serviceId || "") ||
    !/^[a-f0-9]{40}$/.test(sha || "")
  )
    throw new Error("Missing or invalid Render deployment configuration");
  const url = `https://api.render.com/v1/services/${serviceId}/deploys`;
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  async function request(target, options = {}) {
    const response = await fetcher(target, {
      ...options,
      headers,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(`Render API request failed with HTTP ${response.status}`);
    return response.json();
  }
  const deploy = await request(url, {
    method: "POST",
    body: JSON.stringify({ commitId: sha }),
  });
  if (!/^dep-[a-zA-Z0-9]+$/.test(deploy.id || ""))
    throw new Error("Render did not return a valid deploy ID");
  for (let i = 0; i < maxPolls; i++) {
    await wait(15000);
    const state = await request(`${url}/${deploy.id}`);
    if (state.commit?.id && state.commit.id !== sha)
      throw new Error("Render deploy commit mismatch");
    if (state.status === "live") {
      if (state.commit?.id !== sha)
        throw new Error(
          "Render live deployment did not confirm the requested commit",
        );
      return;
    }
    if (
      [
        "build_failed",
        "update_failed",
        "canceled",
        "deactivated",
        "pre_deploy_failed",
      ].includes(state.status)
    )
      throw new Error(`Render deployment failed: ${state.status}`);
  }
  throw new Error(
    "Timed out waiting for Render deployment; inspect its dashboard before retrying",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await deployRender({
      apiKey: process.env.RENDER_API_KEY,
      serviceId: process.env.RENDER_SERVICE_ID,
      sha: process.env.GITHUB_SHA,
    });
    console.log("Render reports the requested deployment is live.");
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Render deployment failed",
    );
    process.exitCode = 1;
  }
}
