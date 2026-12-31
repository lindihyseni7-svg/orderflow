import { ButtonLink, Logo } from "@/components/ui";

export default function NotFound() { return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="grid justify-items-center gap-4"><Logo /><h1 className="wide text-3xl">This page doesn’t exist</h1><p className="text-soft">The address is wrong, or what was here is gone.</p><ButtonLink href="/">To the start</ButtonLink></div></main>; }
