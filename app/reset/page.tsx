import type { Metadata } from "next";
import { Reset } from "@/components/account";

export const metadata: Metadata = { title: "New password" };
export default function Page() { return <Reset />; }
