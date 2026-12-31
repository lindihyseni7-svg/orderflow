import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { whoIs } from "@/server/auth";

export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await whoIs();
  if (!me) redirect("/login");
  return <Shell me={me}>{children}</Shell>;
}
