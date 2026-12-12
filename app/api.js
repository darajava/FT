// Only GitHub Pages needs a separate Worker origin. Local and workers.dev use same-origin requests.
const pagesApi = "https://friday-tunes.darajava.workers.dev";
const onPages = location.hostname === "fridaytunes.xyz";
const origin = onPages ? pagesApi : "";
export const staticOnly = onPages && !pagesApi;

export async function api(path, items) {
  if (staticOnly) throw new Error("Preview only. The import service isn't connected yet.");
  const response = await fetch(origin + "/api/" + path, {
    cache: "no-store",
    ...(items && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    }),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The import service isn't connected to this site.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not reach the import service.");
  return data.result;
}
