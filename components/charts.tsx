"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Range } from "@/core/plan";
import { count, day, inDays } from "./format";
import { cx } from "./ui";

export type Bar = { key: string; label: string; value: number; text: string };
/** Columns over time. The numbers are also in a table, for everybody who doesn't look at the picture. */
export function Columns({ title, bars, height = 150, every = 1 }: { title: string; bars: Bar[]; height?: number; every?: number }) {
  const id = useId(), [over, setOver] = useState<number | null>(null), most = Math.max(...bars.map(({ value }) => value), 0) || 1, shown = over === null ? null : bars[over], top = bars.reduce((all, one) => (one.value > all.value ? one : all), bars[0]!);
  return <figure aria-labelledby={id} className="relative">
    <figcaption id={id} className="sr-only">{title}</figcaption>
    <p aria-hidden className="num h-6 text-sm">{shown ? <><b>{shown.text}</b> <span className="text-soft">{shown.label}</span></> : <span className="text-soft">Highest: {top.text}, {top.label}</span>}</p>
    <div aria-hidden className="flex items-end gap-[2px] border-b-2 border-ink" style={{ height }} onPointerLeave={() => setOver(null)}>{bars.map((bar, index) => <div key={bar.key} onPointerEnter={() => setOver(index)} className="flex h-full flex-1 items-end justify-center"><div className={cx("w-full max-w-16 rounded-t-[4px]", over === index ? "bg-ink" : "bg-blue")} style={{ height: bar.value > 0 ? `max(3px, ${(bar.value / most) * 100}%)` : 0 }} /></div>)}</div>
    <div aria-hidden className="mt-1.5 flex gap-[2px] text-[12px] text-soft">{bars.map((bar, index) => <span key={bar.key} className="min-w-0 flex-1 text-center whitespace-nowrap">{index % every === 0 ? bar.label : ""}</span>)}</div>
    <table className="sr-only"><caption>{title}</caption><tbody>{bars.map((bar) => <tr key={bar.key}><th scope="row">{bar.label}</th><td>{bar.text}</td></tr>)}</tbody></table>
  </figure>;
}
export function Rows({ title, bars }: { title: string; bars: Bar[] }) {
  const most = Math.max(...bars.map(({ value }) => value), 0) || 1;
  return <ul aria-label={title} className="grid gap-3">{bars.map(({ key, label, value, text }) => <li key={key}><span className="flex justify-between gap-3"><span className="truncate">{label}</span><span className="num font-bold whitespace-nowrap">{text}</span></span><span aria-hidden className="mt-1 block h-2.5 rounded-r-[4px] bg-ground"><span className="block h-full rounded-r-[4px] bg-blue" style={{ width: `${Math.max(1, (value / most) * 100)}%` }} /></span></li>)}</ul>;
}

type Point = { day: string; onHand: number | null; reserved: number | null };
/** The stock of the last sixty days as steps, and then when it will be gone. */
export function StockChart({ series, minimum, range }: { series: Point[]; minimum: number; range: Range | null }) {
  const id = useId(), [over, setOver] = useState<number | null>(null), ahead = range ? Math.min(45, Math.max(12, (range.late ?? range.likely * 1.5) + 3)) : 12, past = series.length, all = past + ahead, box = useRef<HTMLElement>(null), [width, setWidth] = useState(720), height = 230, base = height - 24;
  const most = Math.max(...series.map(({ onHand }) => onHand ?? 0), minimum, 4) * 1.12, x = (index: number) => (index / all) * width, y = (value: number) => 10 + (1 - value / most) * (base - 10);
  const steps = (value: (point: Point) => number) => series.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)} ${y(value(point))}H${x(index + 1)}`).join("").replaceAll("ML", "M"), last = series.at(-1)!, free = (last.onHand ?? 0) - (last.reserved ?? 0), now = x(past), shown = over === null ? last : series[over]!;
  useEffect(() => { const element = box.current; if (!element) return; const watch = new ResizeObserver(([entry]) => { if (entry && entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width)); }); watch.observe(element); return () => watch.disconnect(); }, []);
  const end = (days: number) => Math.min(width, x(past + days));
  return <figure ref={box} aria-labelledby={id}><figcaption id={id} className="sr-only">Stock of the last {past} days</figcaption>
    <p className="num mb-1 flex flex-wrap gap-x-5 text-sm"><b>{over === null ? "Today" : day(shown.day)}</b><span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[2px] bg-blue" />{(shown.onHand ?? 0) - (shown.reserved ?? 0)} free</span><span className="flex items-center gap-1.5"><span aria-hidden className="stripes size-3 rounded-[2px]" />{shown.reserved ?? 0} reserved</span></p>
    <svg viewBox={`0 0 ${width} ${height}`} className="block w-full touch-pan-y" role="img" aria-label={`${free} free today`} onPointerMove={(event) => { const place = event.currentTarget.getBoundingClientRect(), index = Math.floor(((event.clientX - place.left) / place.width) * all); setOver(index >= 0 && index < past ? index : null); }} onPointerLeave={() => setOver(null)}>
      <defs><pattern id={`${id}-s`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#ebeafe" /><rect width="2.5" height="5" fill="#3d2ee0" /></pattern></defs>
      {[0, 0.5, 1].map((part) => { const value = Math.round((most / 1.12) * part); return <g key={part}><line x1="0" x2={width} y1={y(value)} y2={y(value)} stroke="#dedeef" /><text x={width} y={y(value) - 4} textAnchor="end" fontSize="11" fill="#54557a">{value}</text></g>; })}
      <path d={`${steps(({ onHand }) => onHand ?? 0)}V${base}H0z`} fill={`url(#${id}-s)`} /><path d={`${steps(({ onHand, reserved }) => (onHand ?? 0) - (reserved ?? 0))}V${base}H0z`} fill="#3d2ee0" />
      {range && free > 0 && <><path d={`M${now} ${y(free)}L${end(range.early)} ${base}H${end(range.late ?? 999)}z`} fill="#ff8f1f" opacity=".22" /><path d={`M${now} ${y(free)}L${end(range.likely)} ${range.likely > ahead ? y(free * (1 - ahead / range.likely)) : base}`} stroke="#c25a00" strokeWidth="2" fill="none" strokeDasharray="5 4" /></>}
      {minimum > 0 && <><line x1="0" x2={width} y1={y(minimum)} y2={y(minimum)} stroke="#10123a" strokeWidth="1.5" strokeDasharray="2 3" /><text x={now + 6} y={y(minimum) - 5} fontSize="11" fontWeight="700" fill="#10123a">Minimum {minimum}</text></>}
      <line x1={now} x2={now} y1="0" y2={base} stroke="#10123a" /><line x1="0" x2={width} y1={base} y2={base} stroke="#10123a" strokeWidth="2" />{over !== null && <rect x={x(over)} width={width / all} y="0" height={base} fill="#10123a" opacity=".18" />}
      <text x="0" y={height - 6} fontSize="11.5" fill="#54557a">{day(series[0]!.day)}</text><text x={now - 5} y={height - 6} textAnchor="end" fontSize="11.5" fontWeight="700" fill="#10123a">Today</text>{range && range.likely <= ahead && free > 0 && <text x={end(range.likely)} y={height - 6} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#944100">{day(inDays(range.likely))}</text>}
    </svg>
    <table className="sr-only"><caption>Stock per day</caption><tbody>{series.map((point) => <tr key={point.day}><th scope="row">{day(point.day)}</th><td>{count(point.onHand ?? 0, "piece")}, {point.reserved ?? 0} reserved</td></tr>)}</tbody></table>
  </figure>;
}
