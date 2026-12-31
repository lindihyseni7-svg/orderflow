import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Print", robots: { index: false } };
export default function PrintLayout({ children }: { children: ReactNode }) { return <main className="min-h-dvh bg-paper p-6 print:p-0">{children}</main>; }
