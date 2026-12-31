import type { Metadata } from "next";
import { Register } from "@/components/account";

export const metadata: Metadata = { title: "Create a shop" };
export default function Page() { return <Register />; }
