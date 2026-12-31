"use client";

import type { Me } from "@/server/auth";
export type { Me };

/** An answer that says no, with the reason for the person and the fields that it is about. */
export class Refused extends Error {
  constructor(readonly status: number, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}
async function refuse(response: Response): Promise<never> {
  const body = (await response.json().catch(() => null)) as { message?: string; fields?: Record<string, string> } | null;
  if (response.status === 401 && location.pathname.startsWith("/app")) location.assign("/login?again");
  throw new Refused(response.status, body?.message ?? "The server didn’t answer. Please try again.", body?.fields);
}
async function send(path: string, init?: RequestInit) {
  const response = await fetch(`/api/${path}`, init).catch(() => { throw new Refused(0, "There is no connection to the server."); });
  return response.ok ? response : refuse(response);
}
export async function call<T = void>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const response = await send(path, { method, ...(body !== undefined && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
  return (response.status === 204 ? undefined : await response.json()) as T;
}
export const get = <T>(path: string) => call<T>("GET", path);
export async function sendForm<T>(path: string, form: FormData) { return (await (await send(path, { method: "POST", body: form })).json()) as T; }
/** Saves a file that the server makes. */
export async function save(path: string, body?: unknown) {
  const response = await send(path, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "file"), url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: name }); link.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
