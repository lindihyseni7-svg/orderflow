export const statuses = ["NEW", "CONFIRMED", "PROCESSING", "READY", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"] as const;
export type Status = (typeof statuses)[number];
/** What can follow. Everything else is refused by the server, whoever asks. */
export const next: Record<Status, readonly Status[]> = {
  NEW: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["PROCESSING", "CANCELLED"], PROCESSING: ["READY", "CANCELLED"], READY: ["SHIPPED", "PROCESSING", "CANCELLED"],
  SHIPPED: ["DELIVERED", "RETURNED"], DELIVERED: ["RETURNED"], CANCELLED: [], RETURNED: [],
};
export const canGo = (from: Status, to: Status) => next[from].includes(to);
/** While an order is in one of these, its goods lie in the storage but belong to somebody. */
export const holding: readonly Status[] = ["CONFIRMED", "PROCESSING", "READY"];
export const isOpen = (status: Status) => status === "NEW" || holding.includes(status);

export type Kind = "RECEIVED" | "RESERVED" | "RELEASED" | "SOLD" | "RETURNED" | "ADJUSTED";
export type Move = { kind: Kind; onHand: number; reserved: number };
/** The movement of one item when its order goes on. Null when the goods stay as they are. */
export function moveFor(from: Status, to: Status, quantity: number): Move | null {
  if (to === "CONFIRMED") return { kind: "RESERVED", onHand: 0, reserved: quantity };
  if (to === "CANCELLED") return holding.includes(from) ? { kind: "RELEASED", onHand: 0, reserved: -quantity } : null;
  if (to === "SHIPPED") return { kind: "SOLD", onHand: -quantity, reserved: -quantity };
  return null;
}
export type Shortage = { sku: string; name: string; wanted: number; available: number };
/** All or nothing: an order is only confirmed when every item is there. */
export const shortagesOf = (items: { sku: string; name: string; quantity: number; available: number }[]): Shortage[] => items.filter(({ quantity, available }) => quantity > available).map(({ sku, name, quantity, available }) => ({ sku, name, wanted: quantity, available: Math.max(0, available) }));
