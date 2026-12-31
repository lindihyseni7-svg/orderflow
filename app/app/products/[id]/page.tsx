import type { Metadata } from "next";
import { Product } from "@/components/product";

export const metadata: Metadata = { title: "Product" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Product id={(await params).id} />; }
