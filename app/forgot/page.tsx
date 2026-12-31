import type { Metadata } from "next";
import { Forgot } from "@/components/account";
import { canMail } from "@/server/mail";

export const metadata: Metadata = { title: "A new password" };
export const dynamic = "force-dynamic";
export default function Page() { return <Forgot canMail={canMail} />; }
