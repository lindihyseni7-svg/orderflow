"use client";

import { useQuery } from "@tanstack/react-query";
import { Boxes, ClipboardList, Compass, Plus, ScanBarcode, Search, User, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { get } from "./api";
import { cx } from "./ui";

type Line = { key: string; title: string; note: string; Icon: LucideIcon; go: () => void };
type Found = { rows: { id: string; number?: number; customer?: string; sku?: string; name?: string; city?: string | null }[] };
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** One field for pages, orders, products and customers. Ctrl+K opens it. */
export function Palette({ pages, canEdit }: { pages: readonly (readonly [string, string, LucideIcon])[]; canEdit: boolean }) {
  const [isOpen, setOpen] = useState(false);
  useEffect(() => { const show = () => setOpen(true), key = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen((now) => !now); } }; addEventListener("open-search", show); addEventListener("keydown", key); return () => { removeEventListener("open-search", show); removeEventListener("keydown", key); }; }, []);
  return isOpen ? <Sheet pages={pages} canEdit={canEdit} onClose={() => setOpen(false)} /> : null;
}
function Sheet({ pages, canEdit, onClose }: { pages: readonly (readonly [string, string, LucideIcon])[]; canEdit: boolean; onClose: () => void }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null), [text, setText] = useState(""), [at, setAt] = useState(0), q = useDeferredValue(text.trim());
  const found = useQuery({ queryKey: ["palette", q], enabled: q.length > 1, placeholderData: (old) => old, queryFn: async () => { const ask = (what: string) => get<Found>(`${what}?${new URLSearchParams({ q })}`), [orders, products, customers] = await Promise.all([ask("orders"), ask("products"), ask("customers")]); return { orders: orders.rows.slice(0, 5), products: products.rows.slice(0, 5), customers: customers.rows.slice(0, 4) }; } }).data;
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  const to = (href: string) => () => { onClose(); router.push(href); }, has = (title: string) => plain(title).includes(plain(text.trim()));
  const lines: Line[] = [
    ...(q.length > 1 && found ? [...found.orders.map((one): Line => ({ key: one.id, title: `Order ${one.number}`, note: one.customer ?? "", Icon: ClipboardList, go: to(`/app/orders/${one.id}`) })), ...found.products.map((one): Line => ({ key: one.id, title: one.name!, note: one.sku ?? "", Icon: Boxes, go: to(`/app/products/${one.id}`) })), ...found.customers.map((one): Line => ({ key: one.id, title: one.name!, note: one.city ?? "Customer", Icon: User, go: to(`/app/customers/${one.id}`) }))] : []),
    ...pages.filter(([, name]) => has(name)).map(([href, name, Icon]): Line => ({ key: href, title: name, note: "Page", Icon, go: to(href) })),
    ...(canEdit ? ([["Write an order", "/app/orders/new", Plus], ["Scan and pack", "/app/scan", ScanBarcode]] as const).filter(([title]) => has(title)).map(([title, href, Icon]): Line => ({ key: href, title, note: "Do it", Icon, go: to(href) })) : []),
    ...(has("Show me around") ? [{ key: "guide", title: "Show me around", note: "Guide", Icon: Compass, go: () => { onClose(); dispatchEvent(new Event("guide")); } }] : []),
  ], now = Math.min(at, lines.length - 1);
  return <dialog ref={dialog} aria-label="Search everything" onClose={onClose} onMouseDown={(event) => { if (event.target === dialog.current) dialog.current?.close(); }} className="mt-[12dvh] w-[calc(100%-24px)] max-w-xl rounded-lg bg-paper p-0 shadow-high">
    <label className="relative block border-b border-line"><span className="sr-only">Search everything</span><Search size={19} className="absolute top-5 left-5 text-soft" aria-hidden /><input autoFocus role="combobox" aria-expanded aria-controls="found" aria-activedescendant={lines[now] ? `found-${now}` : undefined} value={text} onChange={(event) => { setText(event.target.value); setAt(0); }} placeholder="An order, a product, a customer or a page" className="w-full bg-transparent py-4.5 pr-5 pl-13 text-lg outline-none placeholder:text-soft" onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setAt((now + (event.key === "ArrowDown" ? 1 : -1) + lines.length) % Math.max(1, lines.length)); } if (event.key === "Enter") { event.preventDefault(); lines[now]?.go(); } }} /></label>
    <ul id="found" role="listbox" aria-label="Found" className="max-h-[52dvh] overflow-y-auto p-2">{lines.map(({ key, title, note, Icon, go }, index) => <li key={key} id={`found-${index}`} role="option" aria-selected={index === now} ref={(element) => { if (index === now) element?.scrollIntoView({ block: "nearest" }); }} onPointerMove={() => setAt(index)} onClick={go} className={cx("flex cursor-pointer items-center gap-3 rounded-md px-3.5 py-2.5", index === now && "bg-blue-pale")}><Icon size={18} aria-hidden /><span className="min-w-0 flex-1 truncate font-semibold">{title}</span><span className="num text-sm text-soft">{note}</span></li>)}</ul>
    {lines.length === 0 && <p className="px-5 pb-6 text-soft">Nothing was found for “{q}”.</p>}
  </dialog>;
}
