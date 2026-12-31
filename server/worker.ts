import { keepDemosReady, sweep } from "./demo";

/** Cleans up every ten minutes and keeps the demos ready. */
export function startWorker() {
  const tidy = () => sweep().then(keepDemosReady).catch((error: unknown) => console.error("Cleaning up failed:", error instanceof Error ? error.message : error));
  void tidy(); setInterval(() => void tidy(), 10 * 60_000).unref();
}
