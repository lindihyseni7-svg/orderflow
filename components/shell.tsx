"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bell, Boxes, ClipboardList, History, LayoutGrid, LogOut, Menu, ScanBarcode, Search, Settings, Truck, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { call, get, Refused, type Me } from "./api";
import { ago } from "./format";
import { Guide } from "./guide";
import { Palette } from "./palette";
import { ButtonLink, cx, Logo, ToastProvider } from "./ui";

const Person = createContext<Me | null>(null);
export const useMe = () => use(Person)!;
export const useCanEdit = () => useMe().role !== "VIEWER";
const pages = [["/app", "Overview", LayoutGrid], ["/app/orders", "Orders", ClipboardList], ["/app/products", "Products", Boxes], ["/app/buying", "Buying", Truck], ["/app/customers", "Customers", Users], ["/app/reports", "Reports", BarChart3], ["/app/activity", "History", History], ["/app/settings", "Settings", Settings]] as const;

/** A small window below its button. A click elsewhere or Escape closes it. */
function Drop({ label, button, children, className, up }: { label: string; button: ReactNode; children: (close: () => void) => ReactNode; className?: string; up?: boolean }) {
  const [isOpen, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!isOpen) return; const out = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false); }; addEventListener("pointerdown", out); addEventListener("keydown", out); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", out); }; }, [isOpen]);
  return <div ref={box} className="relative"><button type="button" aria-label={label} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className={className}>{button}</button>{isOpen && <div className={cx("absolute right-0 z-40 w-[min(88vw,360px)] rounded-lg bg-paper text-ink shadow-high", up ? "bottom-full mb-2" : "top-full mt-2")}>{children(() => setOpen(false))}</div>}</div>;
}
type Notice = { id: string; kind: string; message: string; productId: string | null; orderId: string | null; readAt: string | null; at: string };
function Notices() {
  const client = useQueryClient(), query = useQuery({ queryKey: ["notices"], queryFn: () => get<{ rows: Notice[]; unread: number }>("notices"), refetchInterval: 30_000 }), unread = query.data?.unread ?? 0;
  const read = async () => { await call("POST", "notices"); await client.invalidateQueries({ queryKey: ["notices"] }); };
  return <Drop label={unread ? `Notices, ${unread} new` : "Notices"} className="relative rounded-md p-2.5 hover:bg-white/15" button={<><Bell size={20} aria-hidden />{unread > 0 && <span className="num absolute top-0.5 right-0 min-w-4.5 rounded-full bg-sun px-1 text-center text-[11px] leading-4.5 font-extrabold text-ink">{Math.min(99, unread)}</span>}</>}>{(close) => <>
    <div className="flex items-center justify-between border-b border-line px-4 py-3"><b className="wide">Notices</b>{unread > 0 && <button type="button" className="text-sm font-bold text-blue underline" onClick={() => void read()}>All read</button>}</div>
    <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">{query.data?.rows.map((one) => { const inside = <><span aria-hidden className={cx("mt-1.5 size-2 shrink-0 rounded-full", one.readAt ? "bg-line" : one.kind === "FILLED" || one.kind === "ORDER" ? "bg-blue" : "bg-sun")} /><span className="min-w-0 flex-1">{one.message}</span><span className="num shrink-0 text-[13px] text-soft">{ago(one.at)}</span></>, look = "flex gap-2.5 px-4 py-2.5 text-sm", href = one.orderId ? `/app/orders/${one.orderId}` : one.productId ? `/app/products/${one.productId}` : "/app/buying"; return <li key={one.id}><Link href={href} onClick={close} className={cx(look, "hover:bg-ground")}>{inside}</Link></li>; })}{query.data?.rows.length === 0 && <li className="px-4 py-8 text-center text-soft">Nothing yet</li>}</ul>
  </>}</Drop>;
}

export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: (times, error) => times < 2 && !(error instanceof Refused && error.status >= 400 && error.status < 500) } } }));
  const path = usePathname(), isHere = (href: string) => (href === "/app" ? path === href : path.startsWith(href)), leave = async () => { await call("POST", "logout"); location.assign("/"); };
  const canScan = me.role !== "VIEWER", bottom = "grid justify-items-center gap-0.5 py-2 text-[11px] font-bold";
  return <QueryClientProvider client={client}><Person value={me}><ToastProvider>
    <a href="#main" className="sr-only z-50 bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed">Skip to the content</a>
    <header className="no-print relative z-30 bg-blue text-white"><div className="wrap flex h-16 items-center gap-5">
      <Link href="/app" aria-label="OrderFlow, overview"><Logo light /></Link>
      <nav aria-label="Pages" className="hidden gap-0.5 lg:flex">{pages.map(([href, name]) => <Link key={href} href={href} aria-current={isHere(href) ? "page" : undefined} className={cx("rounded-md px-2.5 py-1.5 font-semibold", isHere(href) ? "bg-white text-blue-deep" : "text-white hover:bg-white/15")}>{name}</Link>)}</nav>
      <div className="ml-auto flex items-center gap-1">{canScan && <ButtonLink href="/app/scan" look="sun" small className="mr-1 max-lg:hidden"><ScanBarcode size={18} aria-hidden />Scan</ButtonLink>}<button type="button" title="Search everything" aria-label="Search everything, Ctrl K" onClick={() => dispatchEvent(new Event("open-search"))} className="flex items-center gap-2 rounded-md p-2.5 text-sm font-semibold hover:bg-white/15"><Search size={20} aria-hidden /><span className="max-xl:hidden">Ctrl K</span></button><Notices /><button type="button" aria-label={me.isDemo ? "Leave the demo" : "Log out"} title={me.isDemo ? "Leave the demo" : `Log out ${me.name}`} onClick={() => void leave()} className="rounded-md p-2.5 hover:bg-white/15 max-lg:hidden"><LogOut size={20} aria-hidden /></button></div>
    </div></header>
    <main id="main" tabIndex={-1} className="outline-none max-lg:pb-24">{children}</main><Palette pages={pages} canEdit={canScan} /><Guide />
    <nav aria-label="Pages" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
      {[pages[0], pages[1]].map(([href, name, Icon]) => <Link key={href} href={href} aria-current={isHere(href) ? "page" : undefined} className={cx(bottom, isHere(href) ? "text-blue" : "text-soft")}><Icon size={21} aria-hidden />{name}</Link>)}
      {canScan ? <Link href="/app/scan" aria-current={isHere("/app/scan") ? "page" : undefined} className="relative grid justify-items-center text-[11px] font-bold"><span className="-mt-5 grid size-13 place-items-center rounded-full bg-sun text-ink shadow-high"><ScanBarcode size={26} aria-hidden /></span>Scan</Link> : <Link href="/app/reports" className={cx(bottom, isHere("/app/reports") ? "text-blue" : "text-soft")}><BarChart3 size={21} aria-hidden />Reports</Link>}
      <Link href="/app/products" aria-current={isHere("/app/products") ? "page" : undefined} className={cx(bottom, isHere("/app/products") ? "text-blue" : "text-soft")}><Boxes size={21} aria-hidden />Products</Link>
      <Drop up label="More pages" className={cx(bottom, "w-full text-soft")} button={<><Menu size={21} aria-hidden />More</>}>{(close) => <div className="grid py-2">{pages.slice(3).map(([href, name, Icon]) => <Link key={href} href={href} onClick={close} className="flex items-center gap-3 px-5 py-3 font-bold"><Icon size={19} aria-hidden />{name}</Link>)}<button type="button" onClick={() => void leave()} className="flex items-center gap-3 border-t border-line px-5 py-3 font-bold"><LogOut size={19} aria-hidden />{me.isDemo ? "Leave the demo" : "Log out"}</button></div>}</Drop>
    </nav>
  </ToastProvider></Person></QueryClientProvider>;
}
/** The indigo band continues below the menu, and the content begins on top of it. */
export function Page({ title, sub, actions, back, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; name: string }; children: ReactNode }) {
  const me = useMe(), path = usePathname();
  return <>
    <div className="no-print bg-blue text-white"><div className="wrap pt-4 pb-20">
      {me.isDemo && path === "/app" && <aside aria-label="About this demo" className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 border-sun bg-blue-deep px-4 py-2.5 text-sm"><span>A made-up shop with 90 days behind it. It is yours alone and is deleted after a day.</span><ButtonLink href="/register" small look="glass" className="ml-auto">Create your own</ButtonLink></aside>}
      {back && <Link href={back.href} className="mb-1 inline-block text-sm font-semibold underline decoration-white/50 underline-offset-4 hover:decoration-white">{back.name}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h1 className="wide text-[30px] leading-tight md:text-[36px]">{title}</h1>{sub && <div className="mt-1 text-[#dcd9ff]">{sub}</div>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>
    </div></div>
    <div className="wrap -mt-14 pb-14">{children}</div>
  </>;
}
