import { notFound, redirect } from "next/navigation";
import { Print } from "@/components/print";
import { Barcode } from "@/components/ui";
import { whoIs } from "@/server/auth";
import { getProduct } from "@/server/lists";

export const dynamic = "force-dynamic";
/** A sheet of 24 labels, 70 × 35 mm each. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await whoIs(), { id } = await params;
  if (!me) redirect("/login");
  const one = /^[0-9a-f-]{36}$/.test(id) ? await getProduct(me, id).catch(() => null) : null;
  if (!one) notFound();
  return <div className="mx-auto max-w-[194mm]"><Print /><h1 className="sr-only">Labels for {one.name}</h1><ul className="grid grid-cols-3">{Array.from({ length: 24 }, (_, index) => <li key={index} className="grid h-[35mm] content-center overflow-hidden border border-dashed border-line px-3 text-[13px] leading-tight"><b className="truncate">{one.name}</b><Barcode text={one.barcode ?? one.sku} height={48} className="my-1 w-full" /><span className="num flex justify-between gap-2"><span className="truncate">{one.barcode ?? one.sku}</span><b>{one.salePrice} €</b></span></li>)}</ul></div>;
}
