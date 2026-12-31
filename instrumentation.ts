/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { migrate } = await import("./server/migrate");
  const { startWorker } = await import("./server/worker");
  await migrate();
  startWorker();
}
