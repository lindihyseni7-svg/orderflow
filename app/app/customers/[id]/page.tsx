import type { Metadata } from "next";
import { Customer } from "@/components/customers";

export const metadata: Metadata = { title: "Customer" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Customer id={(await params).id} />; }
