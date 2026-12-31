/** A problem that the visitor can understand and do something about. Everything else becomes a plain 500. */
export class Problem extends Error {
  constructor(readonly status: number, message: string, readonly fields?: Record<string, string>) { super(message); }
}
export const notFound = () => new Problem(404, "This doesn’t exist, or it belongs to somebody else.");
