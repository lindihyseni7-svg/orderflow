import type { Metadata } from "next";
import { Suspense } from "react";
import { Scan } from "@/components/scan";

export const metadata: Metadata = { title: "Scan" };
export default function Page() { return <Suspense><Scan /></Suspense>; }
