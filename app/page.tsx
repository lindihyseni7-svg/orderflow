import { ArrowRight } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { DemoButton } from "@/components/account";
import { Race } from "@/components/race";
import { Warehouse } from "@/components/warehouse";
import { Barcode, ButtonLink, Logo } from "@/components/ui";
import { advise, forecast, runsOut } from "@/core/plan";
import { eanOf, goods } from "@/server/story";
import { whoIs } from "@/server/auth";
import board from "@/public/shots/board.webp";
import buying from "@/public/shots/buying.webp";
import importing from "@/public/shots/import.webp";
import pack from "@/public/shots/pack.webp";
import product from "@/public/shots/product.webp";

export const dynamic = "force-dynamic";
const Shot = ({ src, alt, className }: { src: StaticImageData; alt: string; className?: string }) => <Image src={src} alt={alt} unoptimized className={`h-auto w-full rounded-lg shadow-high ${className ?? ""}`} />;
const Title = ({ children, id }: { children: ReactNode; id: string }) => <h2 id={id} className="wide max-w-4xl text-4xl leading-[1.04] md:text-6xl">{children}</h2>;
const steps: [string, string][] = [
  ["New", "An order arrives by hand, from a file, or from your shop over the API."],
  ["Confirmed", "Everything is there: the goods are reserved, and a letter to the customer is written."],
  ["Processing", "The list tells which shelf. The phone checks every piece."],
  ["Ready", "The label is on the parcel. It can only get here complete."],
  ["Shipped", "The pieces leave the stock in this moment, not earlier."],
  ["Delivered", "Or it comes back: good pieces return to the shelf, broken ones don’t."],
];
const people: [string, string][] = [
  ["A shop with two channels", "The same lamp is sold on the website and in the store. Both take it from one stock, so one lamp is never promised twice."],
  ["Three people who pack", "Wrong parcels cost more than slow ones. The scanner says no before the tape is on the box."],
  ["The one who buys", "On Monday there is one list per supplier, with quantities that last until the next delivery."],
  ["The one who asks “where are they?”", "Four mugs are missing. The movements show which order, which delivery or which count, and who did it."],
];
const questions: [string, string][] = [
  ["What happens to an order when something is missing?", "It is saved, but not confirmed. When a delivery arrives, a parcel comes back, or another order is cancelled, the oldest waiting order gets the goods first, by itself."],
  ["Why can’t I just change the stock?", "Because then nobody knows later why it is wrong. You count the shelf and write what you found. The difference becomes one more movement, with your name and your reason. The database itself refuses every other way."],
  ["How good is the forecast?", "It is an average of the last 90 days in which newer days count more, and a range that comes from how much the days differ. It knows nothing about Christmas or a campaign. A new product has no forecast until it was sold."],
  ["Do I need a scanner?", "No. The camera of a phone reads EAN and Code 128 in the browser, and the picture never leaves the phone. A hand scanner works too, because it types like a keyboard. The camera needs a page with https."],
  ["Does it connect with Shopify or a courier?", "Not directly. Shops can send orders over the API, with a number that keeps them from being saved twice, or you import a CSV or Excel file. Tracking numbers are written by hand."],
  ["Are the letters really sent?", "Only when the server has a mail account, and never from the demo. Otherwise they are written, and you copy them."],
  ["Is this a finished product?", "It is a portfolio project of a student. It works and is tested, but there is no company, no support team and no guarantee behind it. It has one storage per shop, one currency, and it calculates no tax."],
];
/** A small example for the page. The numbers come out of the same functions as in the app. */
function example() {
  const plan = forecast([2, 1, 3, 0, 2, 4, 1, 2, 3, 2, 0, 3, 2, 1, 5, 2, 3, 1, 2, 4, 3, 2, 3, 1, 4, 3, 2, 5, 3, 4]), free = 24;
  return { plan, free, range: runsOut(free, plan)!, advice: advise({ plan, available: free, incoming: 0, waiting: 0, minimum: 5, leadDays: 7, coverDays: 30 }) };
}

export default async function Start() {
  const me = await whoIs(), { plan, free, range, advice } = example();
  const enter = me ? <ButtonLink href="/app" look="sun" className="min-h-13 px-7 text-lg">Open OrderFlow</ButtonLink> : <DemoButton look="sun" className="min-h-13 px-7 text-lg">Open the demo</DemoButton>;
  return <>
    <div className="bg-blue text-white"><header className="wrap flex h-18 items-center gap-7"><Link href="/" aria-label="OrderFlow"><Logo light /></Link><nav aria-label="Sections" className="hidden gap-6 font-bold md:flex">{[["#why", "Every number explained"], ["#pack", "Packing"], ["#buy", "Buying"], ["#questions", "Questions"]].map(([href, name]) => <a key={href} href={href} className="underline-offset-4 hover:underline">{name}</a>)}</nav><div className="ml-auto flex items-center gap-2">{me ? <ButtonLink href="/app" look="glass">Open</ButtonLink> : <><Link href="/login" className="px-3 py-2 font-bold underline-offset-4 hover:underline">Log in</Link><ButtonLink href="/register" look="glass" className="max-sm:hidden">Create a shop</ButtonLink></>}</div></header></div>
    <main>
      <div className="relative isolate overflow-clip bg-blue text-white"><Warehouse /><div className="wrap pointer-events-none pt-10 pb-12 *:pointer-events-auto md:pt-20 md:pb-28"><h1 className="wide max-w-5xl text-[46px] leading-[.98] md:text-[92px]">The last one is sold once.</h1><div className="mt-8 flex flex-wrap items-center gap-x-10 gap-y-6"><p className="max-w-xl text-lg md:text-xl">OrderFlow takes the orders of a small shop, reserves the goods, and never promises a piece that isn’t on the shelf.</p><div className="flex flex-wrap items-center gap-4">{enter}<span className="text-sm">No account needed</span></div></div></div></div>
      <section aria-label="Try it" className="bg-[linear-gradient(var(--color-blue)_0_160px,var(--color-ground)_160px)] pb-20 md:pb-28"><div className="wrap"><Race /></div></section>

      <section aria-labelledby="why" className="bg-paper py-20 md:py-28"><div className="wrap"><Title id="why">Ask any number why it is there</Title><div className="mt-12 grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"><div><p className="text-lg">In most lists, the stock is a number that somebody typed. In OrderFlow it is a sum. Goods are received, reserved, sold, returned or counted, and only that moves the number.</p>
        <table className="num mt-8 w-full max-w-md"><caption className="mb-2 text-left font-bold">An example: folding chairs</caption><tbody>{([["Counted at the start", 12], ["Received", 40], ["Came back", 3], ["Sold", -38], ["Counted again: one was broken", -1]] as const).map(([name, value]) => <tr key={name} className="border-t border-line"><td className="py-2">{name}</td><td className="text-right font-bold">{value < 0 ? `−${-value}` : `+${value}`}</td></tr>)}<tr className="border-t-2 border-ink"><th className="wide py-2 text-left text-xl">On the shelf</th><td className="wide text-right text-xl">16</td></tr></tbody></table></div><Shot src={product} alt="A product in the demo: stock of sixty days, the forecast, and the sum of its movements" /></div></div></section>

      <section aria-labelledby="pack" className="bg-ink py-20 text-white md:py-28"><div className="wrap grid items-center gap-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"><div><Title id="pack">The phone checks the parcel</Title><p className="mt-7 max-w-xl text-lg text-[#d3d4f2]">Scan every piece. The wrong product or one too many gives a low sound, and the parcel can’t be closed until exactly the ordered goods were seen.</p>
        <p className="mt-10 mb-4 font-bold">Try it: open the demo on your phone, choose “Scan”, and point it at this shelf.</p><ul className="grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-3">{[0, 3, 7, 12, 16, 22].map((index) => <li key={index} className="rounded-sm bg-paper p-3 text-center text-ink"><b className="block truncate text-sm">{goods[index]![1]}</b><Barcode text={eanOf(index)} height={54} className="mx-auto my-1 w-full max-w-44" /><span className="num text-[13px]">{eanOf(index)}</span></li>)}</ul></div><Shot src={pack} alt="An order is packed on a phone, one piece is still missing" className="mx-auto max-w-80" /></div></section>

      <section aria-labelledby="buy" className="py-20 md:py-28"><div className="wrap"><Title id="buy">Know the day it runs out</Title><div className="mt-12 grid items-center gap-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"><Shot src={buying} alt="What to buy, one list for each supplier" className="max-lg:order-2" /><div><p className="text-lg">{plan.sold} pieces were sold in 30 days, and {free} are left. OrderFlow says: gone in about {range.likely} days, at the earliest in {range.early}{range.late === null ? "" : `, at the latest in ${range.late}`}. The supplier needs 7 days, so order {advice.quantity} {advice.isUrgent ? "today" : advice.quantity > 0 ? "soon" : "later"}.</p><p className="mt-4 text-soft">These sentences are calculated by the same functions as in the app. Each product shows its own calculation, so you can disagree with it.</p></div></div></div></section>

      <section aria-labelledby="way" className="bg-sun py-20 md:py-28"><div className="wrap"><Title id="way">From “I want it” to the door</Title><ol className="mt-12 grid gap-x-3 gap-y-8 sm:grid-cols-2 lg:grid-cols-6">{steps.map(([name, text], index) => <li key={name}><span aria-hidden className="mb-4 flex h-3 items-center bg-ink pr-1">{index < 5 && <ArrowRight size={12} className="ml-auto text-sun" />}</span><h3 className="wide text-xl">{name}</h3><p className="mt-1 pr-3">{text}</p></li>)}</ol><Shot src={board} alt="The board with new, confirmed, processing, ready and shipped orders" className="mt-14" /></div></section>

      <section aria-labelledby="files" className="bg-paper py-20 md:py-28"><div className="wrap grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"><div><Title id="files">Your old list, checked first</Title><p className="mt-7 text-lg">Drop the Excel or CSV file that you have. OrderFlow guesses what the columns mean and tries it out in the real database. Then it takes everything back and tells you what would happen.</p><p className="mt-4 text-soft">With one wrong row, nothing is saved. There is no half-imported list.</p></div><Shot src={importing} alt="An import with mistakes: each wrong row is named" /></div></section>

      <section aria-labelledby="who" className="py-20 md:py-28"><div className="wrap"><Title id="who">Who it helps</Title><ul className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">{people.map(([name, text]) => <li key={name} className="border-t-8 border-blue pt-5"><h3 className="wide text-2xl">{name}</h3><p className="mt-2 max-w-lg text-lg text-soft">{text}</p></li>)}</ul></div></section>

      <section aria-labelledby="questions" className="bg-paper py-20 md:py-28"><div className="wrap grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]"><Title id="questions">Questions</Title><div className="border-t-2 border-ink">{questions.map(([question, answer]) => <details key={question} className="group border-b border-line"><summary className="flex list-none items-center justify-between gap-6 py-5 text-lg font-bold [&::-webkit-details-marker]:hidden">{question}<span aria-hidden className="wide text-2xl text-blue transition-transform group-open:rotate-45">+</span></summary><p className="max-w-2xl pb-6 text-soft">{answer}</p></details>)}</div></div></section>

      <section className="bg-blue py-20 text-white md:py-28"><div className="wrap flex flex-wrap items-end justify-between gap-10"><div><h2 className="wide max-w-3xl text-4xl leading-[1.04] md:text-6xl">A shop with 90 busy days is waiting</h2><p className="mt-5 max-w-xl text-lg">The demo has 24 products, about a thousand made-up orders, and a few problems for you to solve. It is only yours and is deleted after a day.</p></div>{enter}</div></section>
    </main>
    <footer className="bg-ink py-10 text-[#d3d4f2]"><div className="wrap flex flex-wrap items-center justify-between gap-6"><div className="grid gap-2"><Logo light /><p className="text-sm">Built by Arlind Hyseni, a computer science student in Prishtina.</p></div><nav aria-label="More" className="flex flex-wrap gap-6 font-bold"><a href="https://github.com/lindihyseni7-svg/orderflow" className="hover:text-white">Code on GitHub</a><a href="https://arlindhyseni.online" className="hover:text-white">Portfolio</a><Link href="/login" className="hover:text-white">Log in</Link></nav></div></footer>
  </>;
}
