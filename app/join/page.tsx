import type { Metadata } from "next";
import { Join } from "@/components/account";

export const metadata: Metadata = { title: "Welcome" };
export default function Page() { return <Join />; }
