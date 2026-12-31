"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, PackageCheck, Truck } from "lucide-react";
import Link from "next/link";
import { statuses } from "@/core/flow";
import type { Overview as Data } from "@/server/lists";
import { get } from "./api";
import { Columns, Rows } from "./charts";
import { ago, amount, count, day, month, statusTitle } from "./format";
import { Page, useCanEdit } from "./shell";
import { Bones, ButtonLink, cx, Panel, StockBar, Trouble } from "./ui";

export function Overview() {
  const query = useQuery({ queryKey: ["overview"], queryFn: () => get<Data>("overview"), refetchInterval: 60_000 }), canEdit = useCanEdit(), data = query.data;
  const steps = statuses.filter((status) => ["NEW", "CONFIRMED", "PROCESSING", "READY"].includes(status));
  return <Page title={data ? (data.totals.open === 0 ? "Everything is out of the door" : `${count(data.totals.open, "order")} to send`) : "Overview"} sub={data && `${count(data.totals.today, "new order")} today`} actions={canEdit && <><ButtonLink href="/app/import" look="glass">Import</ButtonLink><ButtonLink href="/app/orders/new" look="sun">New order</ButtonLink></>}>
    {query.isError ? <Panel><Trouble error={query.error} retry={() => void query.refetch()} /></Panel> : !data ? <Panel><Bones rows={8} /></Panel> : <div className="grid grid-cols-1 gap-4">
      <Panel><ol className="grid grid-cols-2 lg:grid-cols-4">{steps.map((status, index) => <li key={status} className={cx("border-line max-lg:odd:border-r max-lg:[&:nth-child(-n+2)]:border-b", index > 0 && "lg:border-l")}><Link href={`/app/orders?status=${status}`} className="group block p-5 hover:bg-blue-pale"><span className="flex items-center justify-between font-bold">{statusTitle[status]}<ArrowRight size={18} className="text-blue opacity-0 group-hover:opacity-100" aria-hidden /></span><span className="wide num block text-[44px] leading-tight">{data.status[status] ?? 0}</span><span className="text-sm text-soft">{["wait for stock or for you", "have their goods reserved", "are being packed", "wait for the courier"][index]}</span></Link></li>)}</ol></Panel>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title="Wait for stock" className="lg:col-span-1">{data.waiting.length === 0 ? <p className="flex items-center gap-2 px-5 pt-1 pb-5 text-soft"><PackageCheck size={18} aria-hidden />Every order has its goods.</p> : <ul className="divide-y divide-line pb-1">{data.waiting.map((one) => <li key={one.id}><Link href={`/app/orders/${one.id}`} className="flex items-baseline gap-3 px-5 py-2.5 hover:bg-ground"><b className="num">{one.number}</b><span className="min-w-0 flex-1 truncate">{one.items.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}</span><span className="num text-sm text-sun-ink">{ago(one.createdAt)}</span></Link></li>)}</ul>}
          {data.late.length > 0 && <div className="m-3 mt-2 rounded-md bg-sun-pale p-3 text-sm text-sun-ink"><p className="flex items-center gap-2 font-bold"><Truck size={17} aria-hidden />Late deliveries</p><ul className="mt-1">{data.late.map((one) => <li key={one.id}><Link href="/app/buying" className="underline">{one.supplier}</Link>, expected {day(one.expected)}</li>)}</ul></div>}</Panel>
        <Panel title="Below the minimum" className="lg:col-span-2" action={<Link href="/app/buying" className="text-sm font-bold text-blue underline">What to buy</Link>}>{data.low.length === 0 ? <p className="px-5 pt-1 pb-5 text-soft">All shelves are full enough.</p> : <ul className="grid gap-x-8 gap-y-4 px-5 pt-2 pb-5 sm:grid-cols-2">{data.low.map((one) => <li key={one.id}><Link href={`/app/products/${one.id}`} className="block hover:underline"><span className="mb-1 flex justify-between gap-3"><span className="truncate font-semibold">{one.name}</span><span className={cx("num font-bold whitespace-nowrap", one.onHand - one.reserved <= 0 && "text-red")}>{one.onHand - one.reserved <= 0 ? "Sold out" : `${one.onHand - one.reserved} of ${one.minimum}`}</span></span><StockBar {...one} /></Link></li>)}</ul>}</Panel>
      </div>
      <Panel><dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">{([["All orders", data.totals.orders.toLocaleString("en-GB")], ["Sent", data.totals.done.toLocaleString("en-GB")], ["Cancelled or back", data.totals.cancelled], ["Products", data.totals.products], ["Sold out", data.totals.out], ["Goods in storage", amount(data.totals.value)], ["Sent, not paid", amount(data.totals.unpaid)]] as const).map(([name, value]) => <div key={name} className="px-5 py-4"><dt className="text-sm text-soft">{name}</dt><dd className="num text-xl font-extrabold">{value}</dd></div>)}</dl></Panel>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Orders per day"><div className="px-5 pb-4"><Columns title="Orders per day" every={7} bars={data.days.map((one) => ({ key: one.day, label: day(one.day), value: one.count, text: count(one.count, "order") }))} /></div></Panel>
        <Panel title="Sales per month"><div className="px-5 pb-4"><Columns title="Sales per month" bars={data.months.map((one) => ({ key: one.month, label: month(one.month), value: Number(one.total), text: amount(one.total) }))} /></div></Panel>
        <Panel title="Sold best in 30 days"><div className="px-5 pt-2 pb-5"><Rows title="Best products" bars={data.top.map((one) => ({ key: one.id, label: `${one.name}, ${count(one.pieces, "piece")}`, value: Number(one.total), text: amount(one.total) }))} /></div></Panel>
        <Panel title="Where the money lies"><div className="px-5 pt-2 pb-5"><Rows title="Value of the goods per category" bars={data.stock.map((one) => ({ key: one.category, label: `${one.category}, ${count(one.pieces, "piece")}`, value: Number(one.value), text: amount(one.value) }))} /></div></Panel>
      </div>
    </div>}
  </Page>;
}
