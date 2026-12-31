"use client";

import { AlertTriangle, Check, ChevronLeft, ChevronRight, CircleX, Loader2, X } from "lucide-react";
import Link from "next/link";
import { createContext, use, useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { barsPath } from "@/core/barcode";
import type { Status } from "@/core/flow";
import { statusTitle } from "./format";

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
const looks = { main: "bg-blue text-white hover:bg-blue-deep", sun: "bg-sun text-ink hover:bg-[#ffa445]", plain: "bg-paper border-[1.5px] border-ink text-ink hover:bg-blue-pale", quiet: "text-ink hover:bg-ink/7", danger: "bg-red text-white hover:bg-[#8e1913]", glass: "border-[1.5px] border-white/70 text-white hover:bg-white/15" };
type Look = { look?: keyof typeof looks; small?: boolean; busy?: boolean };
const buttonClass = ({ look = "plain", small }: Look, more?: string) => cx("inline-flex items-center justify-center gap-2 rounded-md font-bold whitespace-nowrap select-none disabled:opacity-50", small ? "min-h-8 px-2.5 text-sm" : "min-h-10 px-4", looks[look], more);
export function Button({ look, small, busy, className, children, ...rest }: ComponentProps<"button"> & Look) { return <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined} className={buttonClass({ ...(look && { look }), ...(small && { small }) }, className)}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{children}</button>; }
export function ButtonLink({ look, small, className, ...rest }: ComponentProps<typeof Link> & Look) { return <Link {...rest} className={buttonClass({ ...(look && { look }), ...(small && { small }) }, className as string)} />; }

export function Field({ label, error, hint, children, className }: { label: string; error?: string | undefined; hint?: ReactNode; className?: string; children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId(), note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return <div className={cx("grid min-w-0 content-start gap-1", className)}><label htmlFor={id} className="text-sm font-bold">{label}</label>{children({ id, ...(error && { "aria-invalid": true as const }), ...(note && { "aria-describedby": note }) })}{error ? <p id={note} className="flex items-start gap-1.5 text-sm text-red"><CircleX size={15} className="mt-0.5 shrink-0" aria-hidden />{error}</p> : hint ? <p id={note} className="text-sm text-soft">{hint}</p> : null}</div>;
}

const tones: Record<Status, string> = { NEW: "border-sun bg-sun-pale text-sun-ink", CONFIRMED: "border-blue bg-blue-pale text-blue-deep", PROCESSING: "border-blue bg-blue-pale text-blue-deep", READY: "border-blue bg-blue text-white", SHIPPED: "border-ink bg-ink text-white", DELIVERED: "border-ink bg-paper text-ink", CANCELLED: "border-edge bg-ground text-soft", RETURNED: "border-red bg-red-pale text-red" };
/** Looks like the tag that hangs on a parcel. */
export const StatusTag = ({ status }: { status: Status }) => <span className={cx("inline-flex items-center gap-1.5 rounded-r-[3px] rounded-l-full border-[1.5px] py-0 pr-2 pl-1.5 text-[13px] leading-5.5 font-bold whitespace-nowrap", tones[status])}><span aria-hidden className="size-1.5 rounded-full bg-current" />{statusTitle[status]}</span>;

/** How full the shelf is: free goods, promised goods, and how much is missing to the minimum. */
export function StockBar({ onHand, reserved, minimum, wide }: { onHand: number; reserved: number; minimum: number; wide?: boolean }) {
  const free = onHand - reserved, all = Math.max(onHand, minimum * 2, 1), size = (value: number) => `${(value / all) * 100}%`;
  return <span role="img" aria-label={`${free} free, ${reserved} reserved, minimum ${minimum}`} className={cx("relative block overflow-hidden rounded-[2px] bg-[#e6e6f3]", wide ? "h-5" : "h-3")}>
    <span className="absolute inset-y-0 left-0 bg-blue" style={{ width: size(free) }} /><span className="stripes absolute inset-y-0" style={{ left: size(free), width: size(reserved) }} />
    <span className="absolute inset-0" style={{ background: `repeating-linear-gradient(90deg, transparent 0 calc(${wide ? "4%" : "8.333%"} - 2px), #fff calc(${wide ? "4%" : "8.333%"} - 2px) ${wide ? "4%" : "8.333%"})` }} />
    {minimum > 0 && <span className={cx("absolute inset-y-0 w-[3px]", free < minimum ? "bg-sun" : "bg-ink/70")} style={{ left: `calc(${size(minimum)} - 1px)` }} />}
  </span>;
}
export const Barcode = ({ text, height = 46, className }: { text: string; height?: number; className?: string }) => { const { path, width } = barsPath(text, height); return <svg role="img" aria-label={`Barcode ${text}`} viewBox={`-10 0 ${width + 20} ${height}`} preserveAspectRatio="none" shapeRendering="crispEdges" className={cx("block bg-white", className)} style={{ height }}><path d={path} fill="#000" /></svg>; };

export const Panel = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => <section className={cx("min-w-0 rounded-lg bg-paper shadow-card", className)}>{title && <header className="flex min-h-13 items-center justify-between gap-3 px-5 pt-3 pb-1"><h2 className="wide text-[17px]">{title}</h2>{action}</header>}{children}</section>;
export const Bones = ({ rows = 5 }: { rows?: number }) => <div role="status" aria-label="Loading" className="grid gap-3 p-5">{Array.from({ length: rows }, (_, index) => <div key={index} className="h-9 animate-[pulse-soft_1.4s_infinite] rounded-md bg-ground" style={{ width: `${100 - (index % 3) * 12}%` }} />)}</div>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="grid justify-items-center gap-2 px-6 py-14 text-center"><p className="wide text-lg">{title}</p>{children && <div className="max-w-md text-soft">{children}</div>}</div>;
export const Trouble = ({ error, retry }: { error: Error; retry?: () => void }) => <div role="alert" className="m-4 flex flex-wrap items-center gap-3 rounded-md bg-red-pale px-4 py-3 text-red"><AlertTriangle size={18} aria-hidden /><span className="min-w-0 flex-1">{error.message}</span>{retry && <Button small onClick={retry}>Try again</Button>}</div>;

/** The dialog of the browser: it keeps the focus inside, closes with Escape and gives the focus back. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby={id} onClose={onClose} onMouseDown={(event) => { if (event.target === dialog.current) dialog.current?.close(); }} className={cx("w-[calc(100%-24px)] rounded-lg border-t-8 border-blue bg-paper p-0 shadow-high", wide ? "max-w-3xl" : "max-w-md")}><div className="grid grid-cols-1 gap-5 p-6"><header className="flex items-start justify-between gap-4"><h2 id={id} className="wide text-xl">{title}</h2><button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="-m-2 rounded-md p-2 hover:bg-ground"><X size={18} aria-hidden /></button></header>{children}</div></dialog>;
}

type Toast = { id: number; text: string; isBad: boolean };
const Toasts = createContext<(text: string, isBad?: boolean) => void>(() => undefined);
export const useToast = () => use(Toasts);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]), next = useRef(0);
  const add = useCallback((text: string, isBad = false) => { const id = ++next.current; setList((all) => [...all.slice(-2), { id, text, isBad }]); setTimeout(() => setList((all) => all.filter((one) => one.id !== id)), isBad ? 9000 : 5000); }, []);
  return <Toasts value={add}>{children}<div aria-live="polite" className="no-print pointer-events-none fixed inset-x-3 bottom-20 z-50 grid justify-items-end gap-2 lg:right-6 lg:bottom-6">{list.map(({ id, text, isBad }) => <div key={id} className={cx("pointer-events-auto flex max-w-lg animate-[rise_.2s] items-start gap-2.5 rounded-md border-l-8 bg-ink px-4 py-3 text-white shadow-high", isBad ? "border-sun" : "border-blue-mid")}>{isBad ? <CircleX size={18} className="mt-0.5 shrink-0 text-sun" aria-hidden /> : <Check size={18} className="mt-0.5 shrink-0" aria-hidden />}<span>{text}</span></div>)}</div></Toasts>;
}
export function Pager({ page, size, count, onPage }: { page: number; size: number; count: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(count / size));
  if (last === 1) return null;
  return <nav aria-label="Pages of the list" className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span className="num text-soft">{(page - 1) * size + 1}–{Math.min(count, page * size)} of {count.toLocaleString("en-GB")}</span><span className="flex gap-2"><Button small disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} aria-hidden />Before</Button><Button small disabled={page >= last} onClick={() => onPage(page + 1)}>Next<ChevronRight size={16} aria-hidden /></Button></span></nav>;
}
export const Tabs = <T extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly (readonly [T, string, number?])[]; value: T; onChange: (value: T) => void }) => <div role="group" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto">{tabs.map(([key, name, number]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cx("min-h-9 rounded-md px-3 text-sm font-bold whitespace-nowrap", value === key ? "bg-ink text-white" : "hover:bg-ink/7")}>{name}{number !== undefined && <span className={cx("num ml-1.5 font-medium", value === key ? "text-white/80" : "text-soft")}>{number.toLocaleString("en-GB")}</span>}</button>)}</div>;
/** A shelf with three rows of cartons. The orange one is the order. */
export const Logo = ({ light }: { light?: boolean }) => <span className={cx("wide inline-flex items-center gap-2.5 text-[19px]", light ? "text-white" : "text-ink")}><svg width="28" height="26" viewBox="0 0 28 26" aria-hidden><path d="M0 0h8v7H0zM10 0h8v7h-8zM0 9.500h8v7H0zM20 9.500h8v7h-8zM0 19h8v7H0zM10 19h8v7h-8zM20 19h8v7h-8z" fill={light ? "#fff" : "#3d2ee0"} /><path d="M13 9.500h8v7h-8z" fill="#ff8f1f" transform="translate(-3 0)" /></svg>OrderFlow</span>;
