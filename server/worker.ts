import { after } from "next/server";
import { keepDemosReady, sweep } from "./demo";

const every = 10 * 60_000;
const tidy = () => sweep().then(keepDemosReady).catch((error: unknown) => console.error("Cleaning up failed:", error instanceof Error ? error.message : error));
/** Cleans up every ten minutes and keeps the demos ready. Vercel stops the server between two visits, so there `tidyAfter` does it. */
export function startWorker() {
  if (process.env.VERCEL) return;
  void tidy(); setInterval(() => void tidy(), every).unref();
}
let last = 0;
/** On Vercel: cleans up after an answer was sent, at most every ten minutes. */
export function tidyAfter() {
  if (!process.env.VERCEL || Date.now() - last < every) return;
  last = Date.now(); after(tidy);
}
