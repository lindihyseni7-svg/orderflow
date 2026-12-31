"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { get } from "./api";
import { date, time } from "./format";
import { Movements } from "./product";
import { Page } from "./shell";
import { Bones, Button, Empty, Panel, Tabs, Trouble } from "./ui";

type Event = { id: string; actor: string; kind: string; message: string; at: string; orderId: string | null; order: number | null; productId: string | null; product: string | null; purchaseId: string | null; purchase: number | null };
const kinds = { ORDER: "Orders", PRODUCT: "Products", STOCK: "Counting", PURCHASE: "Deliveries", CUSTOMER: "Customers", SUPPLIER: "Suppliers", FILE: "Files", PEOPLE: "People", SETTINGS: "Settings" };
function Events() {
  const [kind, setKind] = useState(""), [text, setText] = useState(""), q = useDeferredValue(text.trim()), query = useInfiniteQuery({ queryKey: ["activity", kind, q], queryFn: ({ pageParam }) => get<{ rows: Event[]; next: string | null }>(`activity?kind=${kind}&q=${encodeURIComponent(q)}&before=${pageParam}`), initialPageParam: "", getNextPageParam: (last) => last.next }), rows = query.data?.pages.flatMap((page) => page.rows), days = rows ? [...Map.groupBy(rows, ({ at }) => new Date(at).toDateString())] : [];
  return <Panel><div className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_220px]"><div className="relative"><Search size={17} className="absolute top-3 left-3 text-soft" aria-hidden /><input aria-label="Search" type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Person, order or word" className="field pl-9" /></div><select aria-label="Kind" value={kind} onChange={(event) => setKind(event.target.value)} className="field"><option value="">Everything</option>{Object.entries(kinds).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
    {query.isError ? <Trouble error={query.error} /> : !rows ? <Bones rows={8} /> : rows.length === 0 ? <Empty title="Nothing found" /> : <>{days.map(([day, list]) => <section key={day}><h2 className="border-y border-line bg-ground px-5 py-1.5 text-sm font-bold">{date(list[0]!.at)}</h2><ul className="divide-y divide-line">{list.map((one) => <li key={one.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5"><span className="num w-28 shrink-0 text-sm text-soft">{time(one.at).split(", ")[1]}</span><span className="min-w-0 flex-1 max-sm:basis-full"><b>{one.actor}</b> {one.message}</span>{one.orderId && <Link href={`/app/orders/${one.orderId}`} className="num font-bold text-blue underline">Order {one.order}</Link>}{one.productId && <Link href={`/app/products/${one.productId}`} className="font-bold text-blue underline">{one.product}</Link>}{one.purchaseId && <Link href="/app/buying?tab=deliveries" className="num font-bold text-blue underline">Delivery {one.purchase}</Link>}</li>)}</ul></section>)}{query.hasNextPage && <div className="border-t border-line p-3 text-center"><Button small busy={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Older ones</Button></div>}</>}</Panel>;
}
export function Activity() { const [tab, setTab] = useState<"events" | "stock">("events"); return <Page title="History" sub="Nothing in here can be changed or deleted."><Panel className="mb-4 p-2"><Tabs label="Part" value={tab} onChange={setTab} tabs={[["events", "Who did what"], ["stock", "What moved"]]} /></Panel>{tab === "events" ? <Events /> : <Movements />}</Page>; }
