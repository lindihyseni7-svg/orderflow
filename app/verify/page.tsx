import type { Metadata } from "next";
import { Verify } from "@/components/account";

export const metadata: Metadata = { title: "Your address" };
export default function Page() { return <Verify />; }
