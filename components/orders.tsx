"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Columns3, Rows3, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { canGo, next, statuses, type Status } from "@/core/flow";
import type { OrderLine } from "@/server/lists";
import { call, get, save } from "./api";
import { ago, amount, count, date, originTitle, paymentTitle, statusTitle, stepTitle } from "./format";
import { Page, useCanEdit } from "./shell";
import { Bones, Button, ButtonLink, cx, Empty, Pager, Panel, StatusTag, Tabs, Trouble, useToast } from "./ui";

type Counts = Partial<Record<Status, number>>;
const columns = ["NEW", "CONFIRMED", "PROCESSING", "READY", "SHIPPED"] as const;
/** The step that comes next when all goes well. */
export const following = (status: Status) => next[status].find((one) => !["CANCELLED", "RETURNED"].includes(one));
const goods = (one: OrderLine) => one.items.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ");

function Board() {
  const query = useQuery({ queryKey: ["board"], queryFn: () => get<{ rows: OrderLine[]; counts: Counts }>("board"), refetchInterval: 20_000 }), client = useQueryClient(), toast = useToast(), canEdit = useCanEdit(), [dragged, setDragged] = useState<OrderLine | null>(null), [over, setOver] = useState<Status | null>(null);
  const move = useMutation({ mutationFn: ({ order, to }: { order: OrderLine; to: Status }) => call("POST", `orders/${order.id}/status`, { to, version: order.version }), onSuccess: (_, { order, to }) => toast(`Order ${order.number}: ${statusTitle[to].toLowerCase()}.`), onError: (error) => toast(error.message, true), onSettled: () => client.invalidateQueries() });
  if (query.isError) return <Panel><Trouble error={query.error} retry={() => void query.refetch()} /></Panel>;
  if (!query.data) return <Panel><Bones rows={8} /></Panel>;
  return <div tabIndex={0} role="region" aria-label="Board" className="-mx-4 grid snap-x auto-cols-[82vw] grid-flow-col gap-3 overflow-x-auto px-4 pb-3 sm:auto-cols-[300px] xl:mx-0 xl:auto-cols-fr xl:px-0">{columns.map((status) => {
    const rows = query.data.rows.filter((one) => one.status === status), all = query.data.counts[status] ?? 0, fits = dragged ? canGo(dragged.status, status) : false;
    return <section key={status} aria-label={statusTitle[status]} onDragOver={(event) => { if (fits) { event.preventDefault(); setOver(status); } }} onDragLeave={() => setOver(null)} onDrop={(event) => { event.preventDefault(); setOver(null); if (dragged && fits) move.mutate({ order: dragged, to: status }); setDragged(null); }} className={cx("flex min-h-60 snap-center flex-col rounded-lg bg-[#e6e5fa] p-2 xl:min-w-0", dragged && !fits && dragged.status !== status && "opacity-45", over === status && "outline-3 outline-sun")}>
      <h2 className="flex items-baseline justify-between px-2 pt-1 pb-2.5"><span className="wide">{statusTitle[status]}</span><span className="num font-bold text-soft">{all}</span></h2>
      <ul className="grid max-h-[70vh] content-start gap-2 overflow-y-auto">{rows.map((one) => { const to = following(one.status), isMoving = move.isPending && move.variables.order.id === one.id; return <li key={one.id} draggable={canEdit} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(one.number)); setDragged(one); }} onDragEnd={() => { setDragged(null); setOver(null); }} className={cx("rounded-md bg-paper p-3 shadow-card", canEdit && "cursor-grab active:cursor-grabbing", isMoving && "opacity-50", one.isShort && "border-l-4 border-sun")}>
        <p className="flex items-baseline justify-between gap-2"><Link href={`/app/orders/${one.id}`} className="num font-extrabold hover:underline">{one.number}</Link><span className="num text-[13px] text-soft">{ago(one.createdAt)}</span></p>
        <p className="truncate font-semibold">{one.customer}</p><p className="line-clamp-2 text-sm text-soft">{goods(one)}</p>
        {one.isShort && <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-sun-ink"><TriangleAlert size={14} aria-hidden />Not enough in stock</p>}
        <p className="mt-2 flex items-center justify-between gap-2"><span className="num font-bold">{amount(one.total)}</span>{canEdit && to && !one.isShort && <button type="button" disabled={move.isPending} aria-label={`${statusTitle[to]}: order ${one.number}`} title={stepTitle[to]} onClick={() => move.mutate({ order: one, to })} className="-m-1 flex items-center gap-1 rounded-md p-1 text-sm font-bold text-blue hover:bg-blue-pale">{statusTitle[to]}<ArrowRight size={15} aria-hidden /></button>}</p>
      </li>; })}{rows.length === 0 && <li className="px-2 py-8 text-center text-sm text-soft">Nothing here</li>}</ul>
      {all > rows.length && <Link href={`/app/orders?view=list&status=${status}`} className="px-2 pt-2 text-sm font-bold text-blue underline">All {all}</Link>}
    </section>; })}</div>;
}

function List() {
  const params = useSearchParams(), router = useRouter(), client = useQueryClient(), toast = useToast(), canEdit = useCanEdit(), [chosen, setChosen] = useState<Map<string, OrderLine>>(new Map()), [search, setSearch] = useState(params.get("q") ?? "");
  const set = (values: Record<string, string>) => { const now = new URLSearchParams(params); now.set("view", "list"); now.delete("page"); for (const [key, value] of Object.entries(values)) if (value) now.set(key, value); else now.delete(key); setChosen(new Map()); router.replace(`/app/orders?${now}`, { scroll: false }); };
  const sent = new URLSearchParams(params); sent.delete("view"); const key = sent.toString(), filtered = ["q", "status", "payment", "origin", "from", "to", "short"].some((name) => params.get(name));
  const query = useQuery({ queryKey: ["orders", key], queryFn: () => get<{ rows: OrderLine[]; count: number; page: number; size: number; counts: Counts }>(`orders?${key}`), placeholderData: keepPreviousData, refetchInterval: 30_000 }), data = query.data, status = (params.get("status") ?? "") as Status | "";
  const many = useMutation({ mutationFn: (to: Status) => call<{ done: number; failed: string[] }>("POST", "orders/status", { ids: [...chosen.keys()], to }), onSuccess: ({ done, failed }, to) => { if (done > 0) toast(`${count(done, "order")}: ${statusTitle[to].toLowerCase()}.`); if (failed.length > 0) toast(`${count(failed.length, "order")} stayed: ${failed[0]}`, true); setChosen(new Map()); void client.invalidateQueries(); }, onError: (error) => toast(error.message, true) });
  const steps = chosen.size === 0 ? [] : statuses.filter((to) => to !== "RETURNED" && [...chosen.values()].every((one) => canGo(one.status, to)));
  return <Panel>
    <div className="grid gap-3 p-3"><Tabs label="Status" value={status} onChange={(value) => set({ status: value })} tabs={[["", "All", data ? Object.values(data.counts).reduce((all, one) => all + one, 0) : undefined!], ...statuses.map((one) => [one, statusTitle[one], data?.counts[one] ?? 0] as const)]} />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_150px_150px_150px_150px_150px]"><form role="search" className="relative max-lg:col-span-2" onSubmit={(event) => { event.preventDefault(); set({ q: search.trim() }); }}><Search size={17} className="absolute top-3 left-3 text-soft" aria-hidden /><input aria-label="Search" type="search" value={search} onChange={(event) => { setSearch(event.target.value); if (!event.target.value) set({ q: "" }); }} onBlur={() => { if (search.trim() !== (params.get("q") ?? "")) set({ q: search.trim() }); }} placeholder="Number, customer, product" className="field pl-9" /></form>
        <select aria-label="Payment" value={params.get("payment") ?? ""} onChange={(event) => set({ payment: event.target.value })} className="field"><option value="">Every payment</option>{Object.entries(paymentTitle).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
        <select aria-label="Origin" value={params.get("origin") ?? ""} onChange={(event) => set({ origin: event.target.value })} className="field"><option value="">Every origin</option>{Object.entries(originTitle).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
        <input aria-label="From" type="date" value={params.get("from") ?? ""} onChange={(event) => set({ from: event.target.value })} className="field" /><input aria-label="To" type="date" value={params.get("to") ?? ""} onChange={(event) => set({ to: event.target.value })} className="field" />
        <select aria-label="Order of the list" value={params.get("sort") ?? "new"} onChange={(event) => set({ sort: event.target.value })} className="field max-lg:col-span-2"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="total">Largest first</option><option value="customer">By customer</option></select></div></div>
    {chosen.size > 0 && <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-ink px-4 py-2.5 text-white"><b className="mr-2">{count(chosen.size, "order")} chosen</b>{steps.map((to) => <Button key={to} small look={to === "CANCELLED" ? "glass" : "sun"} busy={many.isPending && many.variables === to} disabled={many.isPending} onClick={() => many.mutate(to)}>{stepTitle[to]}</Button>)}{steps.length === 0 && <span className="text-sm">These have no next step in common.</span>}<Button small look="glass" className="ml-auto" onClick={() => setChosen(new Map())}>Done</Button></div>}
    {query.isError ? <Trouble error={query.error} retry={() => void query.refetch()} /> : !data ? <Bones rows={10} /> : data.rows.length === 0 ? <Empty title={filtered ? "Nothing fits to this filter" : "No orders yet"}>{filtered ? <Button onClick={() => { setSearch(""); router.replace("/app/orders?view=list"); }}>Show everything</Button> : canEdit && <ButtonLink look="main" href="/app/orders/new">Write the first one</ButtonLink>}</Empty> : <><ul className={cx("divide-y divide-line border-t border-line", query.isPlaceholderData && "opacity-60")}>{data.rows.map((one) => <li key={one.id} className={cx("flex items-center gap-3 px-4 hover:bg-ground", chosen.has(one.id) && "bg-blue-pale")}>
      {canEdit && <input type="checkbox" aria-label={`Choose order ${one.number}`} checked={chosen.has(one.id)} onChange={() => { const now = new Map(chosen); if (!now.delete(one.id)) now.set(one.id, one); setChosen(now); }} className="size-4.5 shrink-0 accent-blue" />}
      <Link href={`/app/orders/${one.id}`} className="grid min-w-0 flex-1 grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-4 py-3 lg:grid-cols-[60px_minmax(0,1fr)_minmax(0,1.6fr)_96px_100px_84px_124px]"><b className="num">{one.number}</b><span className="min-w-0"><span className="block truncate font-semibold">{one.customer}</span><span className="block truncate text-[13px] text-soft">{one.city} · {originTitle[one.origin]}</span></span><span className="truncate text-soft max-lg:hidden">{goods(one)}</span><span className="num text-soft max-lg:hidden">{date(one.createdAt)}</span><span className="num text-right font-bold max-lg:hidden">{amount(one.total)}</span><span className={cx("text-sm max-lg:hidden", one.payment === "UNPAID" ? "font-bold text-sun-ink" : "text-soft")}>{paymentTitle[one.payment]}</span><span className="grid justify-items-end gap-1 lg:justify-items-start"><span className="num font-bold lg:hidden">{amount(one.total)}</span><StatusTag status={one.status} /></span></Link></li>)}</ul>
      <Pager page={data.page} size={data.size} count={data.count} onPage={(page) => { const now = new URLSearchParams(params); now.set("page", String(page)); router.replace(`/app/orders?${now}`); }} /></>}
  </Panel>;
}
export function Orders() {
  const params = useSearchParams(), router = useRouter(), canEdit = useCanEdit(), toast = useToast(), isList = params.has("view") ? params.get("view") === "list" : params.has("status");
  const filter = new URLSearchParams(params); filter.delete("view"); filter.delete("page");
  return <Page title="Orders" actions={<><div role="group" aria-label="View" className="flex rounded-md border-[1.5px] border-white/70">{([[false, "Board", Columns3], [true, "List", Rows3]] as const).map(([value, name, Icon]) => <button key={name} type="button" aria-pressed={isList === value} onClick={() => router.replace(value ? "/app/orders?view=list" : "/app/orders")} className={cx("flex min-h-9 items-center gap-2 px-3 font-bold", isList === value ? "bg-white text-blue-deep" : "hover:bg-white/15")}><Icon size={17} aria-hidden />{name}</button>)}</div>
    {isList && <select aria-label="Export this list" value="" onChange={(event) => { const format = event.target.value; if (format) save(`export?what=orders&format=${format}&${filter}`).then((name) => toast(`Saved as ${name}.`), (error: Error) => toast(error.message, true)); }} className="min-h-10 rounded-md border-[1.5px] border-white/70 bg-blue px-3 font-bold"><option value="">Export</option><option value="csv">CSV</option><option value="xlsx">Excel</option></select>}
    {canEdit && <ButtonLink href="/app/orders/new" look="sun">New order</ButtonLink>}</>}>{isList ? <List /> : <Board />}</Page>;
}
