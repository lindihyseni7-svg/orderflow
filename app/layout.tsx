import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { siteUrl } from "@/server/mail";

export const metadata: Metadata = { metadataBase: new URL(siteUrl), title: { default: "OrderFlow – orders and stock that always agree", template: "%s – OrderFlow" }, description: "Takes orders, reserves the goods, and explains every number in the storage. Nobody can buy what isn’t there.", openGraph: { type: "website", siteName: "OrderFlow" } };
export const viewport: Viewport = { themeColor: "#3d2ee0", width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
