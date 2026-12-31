"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Report } from "@/server/lists";
import { get } from "./api";
import { Rows } from "./charts";
import { amount, count, date, inDays, today } from "./format";
import { Page } from "./shell";
import { Bones, cx, Panel, Tabs, Trouble } from "./ui";

const spans = [["6", "7 days"], ["29", "30 days"], ["89", "90 days"]] as const;
export function Reports() {
  const [from, setFrom] = useState(() => inDays(-29)), [to, setTo] = useState(today), query = useQuery({ queryKey: ["report", from, to], queryFn: () => get<Report>(`report?from=${from}&to=${to}`), placeholderData: keepPreviousData, enabled: Boolean(from && to) }), proof = useQuery({ queryKey: ["proof"], queryFn: () => get<{ products: number; movements: number; wrong: number }>("proof") }), data = query.data;
  return <Page title="Reports"><div className="grid grid-cols-1 gap-4">
    <Panel><div className="flex flex-wrap items-center gap-3 p-3"><Tabs label="Time" value={to === today() ? (spans.find(([days]) => from === inDays(-Number(days)))?.[0] ?? "") : ""} onChange={(days) => { setFrom(inDays(-Number(days))); setTo(today()); }} tabs={spans} /><span className="ml-auto flex items-center gap-2 max-sm:ml-0"><input aria-label="From" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="field w-auto" /><span aria-hidden>–</span><input aria-label="To" type="date" value={to} min={from} max={today()} onChange={(event) => setTo(event.target.value)} className="field w-auto" /></span></div>
      {data && <dl className="grid grid-cols-2 border-t border-line lg:grid-cols-5">{([["Sales", amount(data.revenue)], ["Profit on the goods", amount(data.profit)], ["Orders sent", data.orders], ["Pieces sent", data.pieces.toLocaleString("en-GB")], ["Usually sent after", data.hours === null ? "–" : data.hours < 48 ? `${Math.round(data.hours)} hours` : `${(data.hours / 24).toFixed(1)} days`]] as const).map(([name, value]) => <div key={name} className="px-5 py-4"><dt className="text-sm text-soft">{name}</dt><dd className="wide num text-xl sm:text-2xl">{value}</dd></div>)}</dl>}</Panel>
    {query.isError ? <Panel><Trouble error={query.error} /></Panel> : !data ? <Panel><Bones rows={8} /></Panel> : <div className={cx("grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]", query.isPlaceholderData && "opacity-60")}>
      <Panel title="What earned the money">{data.products.length === 0 ? <p className="px-5 pb-5 text-soft">Nothing was sent in this time.</p> : <div className="mt-1 max-h-[640px] overflow-auto" tabIndex={0} role="region" aria-label="Products by profit"><table className="w-full"><thead className="sticky top-0 bg-paper text-left text-sm text-soft"><tr><th className="px-5 py-2 font-medium">Product</th><th className="py-2 text-right font-medium">Pieces</th><th className="px-3 py-2 text-right font-medium">Sales</th><th className="py-2 pr-5 text-right font-medium">Profit</th></tr></thead><tbody className="divide-y divide-line border-t border-line">{data.products.map((one) => <tr key={one.id}><td className="px-5 py-2.5"><Link href={`/app/products/${one.id}`} className="font-semibold hover:underline">{one.name}</Link></td><td className="num text-right">{one.pieces}</td><td className="num px-3 text-right whitespace-nowrap">{amount(one.revenue)}</td><td className="num pr-5 text-right font-bold whitespace-nowrap">{amount(one.profit)}</td></tr>)}</tbody></table></div>}</Panel>
      <div className="grid grid-cols-1 gap-4"><Panel title="Sales per category"><div className="px-5 pt-2 pb-5"><Rows title="Sales per category" bars={data.categories.map((one) => ({ key: one.category, label: one.category, value: Number(one.revenue), text: amount(one.revenue) }))} /></div></Panel>
        <Panel title="Why orders were lost"><div className="px-5 pt-2 pb-5">{data.back.length === 0 ? <p className="text-soft">None were cancelled or came back.</p> : <Rows title="Reasons" bars={data.back.map((one) => ({ key: one.reason, label: one.reason, value: one.count, text: String(one.count) }))} />}</div></Panel>
        <Panel title="Lies around">{data.dead.length === 0 ? <p className="px-5 pb-5 text-soft">Everything was sold in the last 45 days.</p> : <ul className="divide-y divide-line pb-2">{data.dead.map((one) => <li key={one.id} className="flex justify-between gap-4 px-5 py-2.5"><span><Link href={`/app/products/${one.id}`} className="font-semibold hover:underline">{one.name}</Link><span className="block text-sm text-soft">{one.last ? `Last sold ${date(one.last)}` : "Never sold"}, {count(one.onHand, "piece")}</span></span><b className="num">{amount(one.value)}</b></li>)}</ul>}</Panel>
        <Panel title="Does everything add up?"><div className="flex gap-3 px-5 pt-1 pb-5">{proof.data ? (proof.data.wrong === 0 ? <><ShieldCheck className="mt-0.5 shrink-0 text-blue" aria-hidden /><p><b>Yes.</b> {proof.data.movements.toLocaleString("en-GB")} movements were added up again, and the stock of all {proof.data.products} products is right. The reserved goods are exactly those of the open orders.</p></> : <><ShieldAlert className="mt-0.5 shrink-0 text-red" aria-hidden /><p role="alert"><b>No.</b> {count(proof.data.wrong, "product has", "products have")} another stock than the movements. This is a bug in OrderFlow.</p></>) : <p className="text-soft">Adding up…</p>}</div></Panel></div>
    </div>}
  </div></Page>;
}
