import type { Kind, Status } from "@/core/flow";

export const statusTitle: Record<Status, string> = { NEW: "New", CONFIRMED: "Confirmed", PROCESSING: "Processing", READY: "Ready", SHIPPED: "Shipped", DELIVERED: "Delivered", CANCELLED: "Cancelled", RETURNED: "Returned" };
/** What a button says that brings an order there. */
export const stepTitle: Record<Status, string> = { NEW: "New", CONFIRMED: "Confirm and reserve", PROCESSING: "Start packing", READY: "Ready to ship", SHIPPED: "Ship it", DELIVERED: "It arrived", CANCELLED: "Cancel", RETURNED: "It came back" };
export const kindTitle: Record<Kind, string> = { RECEIVED: "Received", RESERVED: "Reserved", RELEASED: "Released", SOLD: "Sold", RETURNED: "Came back", ADJUSTED: "Counted" };
export const paymentTitle: Record<string, string> = { UNPAID: "Not paid", PAID: "Paid", REFUNDED: "Refunded" };
export const originTitle: Record<string, string> = { PERSON: "By hand", FILE: "From a file", API: "Online shop" };
export const amount = (value: string | number | null | undefined) => (value === null || value === undefined ? "–" : `${(typeof value === "number" ? value.toFixed(2) : value).replace(/\B(?=(\d{3})+(?=\.))/g, ",")}\u00a0€`);
const days = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }), short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const at = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value);
export const date = (value: string | null | undefined) => (value ? days.format(at(value)) : "–");
export const day = (value: string) => short.format(at(value));
export const time = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const month = (value: string) => new Intl.DateTimeFormat("en-GB", { month: "short" }).format(at(`${value}-15`));
export const ago = (value: string) => { const minutes = Math.max(0, (Date.now() - new Date(value).getTime()) / 60_000); return minutes < 1 ? "now" : minutes < 60 ? `${Math.floor(minutes)} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`; };
export const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString("en-GB")} ${value === 1 ? one : many}`;
export const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "0");
export const inDays = (value: number) => new Date(Date.now() + value * 86_400_000).toISOString().slice(0, 10);
export const today = () => new Date().toISOString().slice(0, 10);
