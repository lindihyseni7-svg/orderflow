"use client";

import { useEffect, useState } from "react";
import type { Race as Result } from "@/server/race";
import { call } from "./api";
import { count } from "./format";
import { Button, cx } from "./ui";

const buyers = Array.from({ length: 50 }, (_, index) => index + 1);
/** Fifty real orders for one real piece, sent to the database of this server in one moment. The picture replays the times that were measured. */
export function Race() {
  const [data, setData] = useState<Result>(), [isWaiting, setWaiting] = useState(false), [trouble, setTrouble] = useState<string>(), [shown, setShown] = useState(0), order = data?.careful.order ?? [], isPlaying = Boolean(data) && shown < order.length;
  useEffect(() => { if (!data) return; const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches; if (isCalm) { const timer = setTimeout(() => setShown(order.length), 0); return () => clearTimeout(timer); } const timer = setInterval(() => setShown((now) => Math.min(order.length, now + 1)), 34); return () => clearInterval(timer); }, [data, order.length]);
  const known = new Map(order.slice(0, shown).map((one) => [one.buyer, one])), winner = order.find(({ isSold }) => isSold), isDone = Boolean(data) && !isPlaying;
  const start = async () => { setShown(0); setData(undefined); setTrouble(undefined); setWaiting(true); try { setData(await call<Result>("POST", "race")); } catch (error) { setTrouble((error as Error).message); } setWaiting(false); };
  return <div className="grid overflow-hidden rounded-lg bg-paper text-ink shadow-high lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
    <div className="p-5 md:p-7"><p className="mb-4 flex justify-between gap-4 font-bold"><span>50 buyers</span><span className="num text-soft">{data ? `${Math.max(...order.slice(0, Math.max(1, shown)).map(({ ms }) => ms))} ms` : "0 ms"}</span></p>
      <ul aria-label="Buyers" className="grid grid-cols-10 gap-1.5 md:gap-2">{buyers.map((buyer) => { const one = known.get(buyer); return <li key={buyer} className={cx("num grid aspect-square place-items-center rounded-[3px] text-[12px] font-bold md:text-sm", !one ? cx("bg-blue text-white", isWaiting && "animate-[pulse-soft_1s_infinite]") : one.isSold ? "scale-115 bg-sun text-ink outline-3 outline-ink" : "bg-[#ecebf7] text-[#6a6b8c]")}><span className="sr-only">Buyer </span>{buyer}{one && <span className="sr-only">{one.isSold ? " got it" : " has to wait"}</span>}</li>; })}</ul>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft"><span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[2px] bg-blue" />wants it</span><span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[2px] bg-sun" />got it</span><span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[2px] bg-[#dcdbee]" />saved, waits for the next delivery</span></p></div>
    <div className="flex flex-col border-line p-5 max-lg:border-t md:p-7 lg:border-l">
      <div aria-hidden className="mb-5 flex h-28 items-end justify-center border-b-8 border-ink"><div className={cx("relative grid h-22 w-28 place-items-center bg-sun transition-all duration-500", isDone && "translate-y-[-14px] opacity-25")}><span className="absolute inset-y-0 left-1/2 w-3 -translate-x-1/2 bg-[#d9720a]" /><span className="wide relative bg-paper px-2.5 py-0.5 text-lg">{isDone ? 0 : 1}</span></div></div>
      <div aria-live="polite" className="mb-6 flex-1">{trouble ? <p className="text-red">{trouble}</p> : isDone && data && winner ? <><p className="wide text-2xl">Buyer {winner.buyer} has it.</p><p className="mt-1">The other 49 orders are saved and wait. All of it took {data.careful.ms} ms.</p><p className="mt-4 rounded-md bg-sun-pale px-3 py-2.5 text-sun-ink">A shop that first looks and then writes sold the same piece <b>{count(data.naive.sold, "time")}</b> just now, on the same server.</p></> : <><p className="wide text-2xl">One piece is left.</p><p className="mt-1 text-soft">All fifty press “Buy” in the same moment. These are real orders in a real database, not an animation that knows the end.</p></>}</div>
      <Button look="main" className="min-h-13 text-lg" busy={isWaiting || isPlaying} onClick={() => void start()}>{data ? "Once more" : "Let them buy"}</Button></div>
  </div>;
}
