import type { Metadata } from "next";
import { Buying } from "@/components/buying";

export const metadata: Metadata = { title: "Buying" };
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) { const { tab } = await searchParams; return <Buying tab={tab === "deliveries" || tab === "suppliers" ? tab : "advice"} />; }
