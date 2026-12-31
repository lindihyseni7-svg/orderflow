import { notFound, redirect } from "next/navigation";
import { Print } from "@/components/print";
import { Barcode } from "@/components/ui";
import { whoIs } from "@/server/auth";
import { getOrder } from "@/server/lists";

export const dynamic = "force-dynamic";
/** The label for the parcel, and below it the list that goes inside. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await whoIs(), { id } = await params;
  if (!me) redirect("/login");
  const order = /^[0-9a-f-]{36}$/.test(id) ? await getOrder(me, id).catch(() => null) : null;
  if (!order) notFound();
  const address = order.shipTo ? [order.shipTo] : [order.street, order.city, order.country].filter(Boolean);
  return <div className="mx-auto max-w-[190mm]"><Print />
    <section className="grid max-w-[120mm] gap-5 border-4 border-ink p-6"><p className="flex justify-between text-sm"><span>From <b>{me.workspace}</b></span><span className="num">{order.items.reduce((sum, { quantity }) => sum + quantity, 0)} pieces</span></p><div><p className="text-sm">To</p><p className="wide text-2xl">{order.customer}</p>{address.map((text) => <p key={text} className="text-lg">{text}</p>)}{order.phone && <p>{order.phone}</p>}</div>{order.payment === "UNPAID" && <p className="border-2 border-ink px-3 py-2 text-lg font-extrabold">To pay: {order.total} EUR</p>}<div><Barcode text={`OF-${order.number}`} height={70} className="w-full" /><p className="wide num mt-1 text-xl">OF-{order.number}</p></div></section>
    <section className="mt-10"><h1 className="wide text-2xl">Order {order.number}</h1><table className="mt-4 w-full"><thead><tr className="border-b-2 border-ink text-left"><th className="py-1.5">Shelf</th><th>Product</th><th>SKU</th><th className="text-right">Pieces</th><th className="text-right">Price</th></tr></thead><tbody>{order.items.map((one) => <tr key={one.productId} className="num border-b border-line"><td className="py-2">{one.place ?? "–"}</td><td>{one.name}</td><td>{one.sku}</td><td className="text-right font-bold">{one.quantity}</td><td className="text-right">{one.price}</td></tr>)}</tbody><tfoot><tr className="num text-lg font-extrabold"><td colSpan={4} className="py-2">Total</td><td className="text-right">{order.total} EUR</td></tr></tfoot></table>{order.note && <p className="mt-4">{order.note}</p>}</section>
  </div>;
}
