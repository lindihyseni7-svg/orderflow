import type { Metadata } from "next";
import { Activity } from "@/components/activity";

export const metadata: Metadata = { title: "History" };
export default function Page() { return <Activity />; }
