"use client";

import { useQuery, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { call, get, Refused } from "./api";
import { Barcode, Button, cx, Field, Logo } from "./ui";

const shelf = ["4006", "2517", "0381", "6644", "1029", "7753", "3308", "9912", "5470", "8126", "2093", "6615"];
function Frame({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return <main className="grid min-h-dvh bg-blue lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
    <div className="flex flex-col bg-paper px-6 py-6 sm:px-14"><Link href="/" aria-label="OrderFlow, start"><Logo /></Link><div className="my-auto w-full max-w-sm py-10"><h1 className="wide mb-6 text-4xl">{title}</h1>{children}{foot && <div className="mt-7 text-soft">{foot}</div>}</div></div>
    <div aria-hidden className="hidden grid-cols-3 content-center gap-x-3 gap-y-0 overflow-hidden p-14 lg:grid">{shelf.map((text, index) => <div key={text} className="border-b-8 border-[#1f1590] pt-8"><div className={cx("grid h-32 content-end p-3", index === 4 ? "bg-sun" : index === 7 ? "invisible" : "bg-blue-mid")}><Barcode text={`${text}${text}`} height={26} className="w-24" /></div></div>)}</div>
  </main>;
}
type Item = { name: string; label: string; type?: string; complete: string; hint?: string };
function Form({ items, path, button, extra = {}, onDone }: { items: Item[]; path: string; button: string; extra?: object; onDone?: () => void }) {
  const [error, setError] = useState<Refused>(), [isBusy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = event.currentTarget; setBusy(true); try { await call("POST", path, { ...Object.fromEntries(new FormData(form)), ...extra }); if (onDone) onDone(); else location.assign("/app"); } catch (problem) { const refused = problem as Refused; setError(refused); setBusy(false); const first = items.find(({ name }) => refused.fields[name]); if (first) (form.elements.namedItem(first.name) as HTMLElement).focus(); } };
  return <form className="grid gap-4" noValidate onSubmit={(event) => void submit(event)}>{items.map(({ name, label, type = "text", complete, hint }) => <Field key={name} label={label} error={error?.fields[name]} hint={hint}>{(props) => <input {...props} name={name} type={type} autoComplete={complete} className="field" />}</Field>)}{error && Object.keys(error.fields).length === 0 && <p role="alert" className="rounded-md bg-red-pale px-3 py-2 text-red">{error.message}</p>}<Button type="submit" look="main" busy={isBusy} className="mt-1 min-h-11">{button}</Button></form>;
}
export function DemoButton({ children = "Try the demo", ...rest }: { children?: ReactNode; look?: "main" | "plain" | "sun"; className?: string }) {
  const [isBusy, setBusy] = useState(false), [error, setError] = useState<string>();
  return <span className="inline-grid gap-1"><Button {...rest} busy={isBusy} onClick={() => { setBusy(true); call("POST", "demo").then(() => location.assign("/app")).catch((problem: Error) => { setError(problem.message); setBusy(false); }); }}>{children}</Button>{error && <span role="alert" className="rounded-sm bg-red-pale px-2 py-1 text-sm text-red">{error}</span>}</span>;
}
const Try = () => <p className="flex flex-wrap items-center gap-3 border-t border-line pt-6">Only looking around? <DemoButton>Open the demo</DemoButton></p>, link = "font-bold text-blue underline";
const password: Item = { name: "password", label: "Password", type: "password", complete: "new-password", hint: "At least 10 letters." }, email: Item = { name: "email", label: "E-mail", type: "email", complete: "email" };

const LoginForm = () => { const params = useSearchParams(); return <>{params.has("again") && <p className="mb-4 rounded-md bg-sun-pale px-3 py-2">You were logged out. Please log in again.</p>}<Form path="login" button="Log in" items={[email, { name: "password", label: "Password", type: "password", complete: "current-password" }]} /></>; };
export const Login = () => <Frame title="Log in" foot={<div className="grid gap-5"><p><Link href="/forgot" className={link}>Forgot the password?</Link></p><p>No account? <Link href="/register" className={link}>Create a shop</Link></p><Try /></div>}><Suspense><LoginForm /></Suspense></Frame>;
export const Register = () => <Frame title="Create a shop" foot={<div className="grid gap-5"><p>Have an account? <Link href="/login" className={link}>Log in</Link></p><Try /></div>}><Form path="register" button="Create it" items={[{ name: "name", label: "Your name", complete: "name" }, { name: "company", label: "Shop", complete: "organization", hint: "It stands below the letters to your customers." }, email, password]} /></Frame>;
export function Forgot({ canMail }: { canMail: boolean }) {
  const [isSent, setSent] = useState(false);
  return <Frame title="A new password" foot={<Link href="/login" className={link}>Back to the login</Link>}>{!canMail ? <p>This server can’t send e-mails. An admin of your workspace can make a link to a new password for you: Settings, People, the key beside your name.</p> : isSent ? <p role="status">If there is an account with this address, the link is on its way. It works for one hour.</p> : <Form path="forgot" button="Send me a link" items={[email]} onDone={() => setSent(true)} />}</Frame>;
}
const useToken = () => useSearchParams().get("token") ?? "";
const ResetForm = () => <Form path="reset" button="Save and log in" extra={{ token: useToken() }} items={[{ ...password, label: "New password" }]} />;
export const Reset = () => <Frame title="Choose a new password"><Suspense><ResetForm /></Suspense></Frame>;
function VerifyText() { const token = useToken(), [text, setText] = useState("One moment…"), started = useRef(false); useEffect(() => { if (started.current) return; started.current = true; call("POST", "verify", { token }).then(() => setText("Thank you, your address is confirmed."), (error: Error) => setText(error.message)); }, [token]); return <p role="status">{text}</p>; }
export const Verify = () => <Frame title="Your address" foot={<Link href="/app" className={link}>To OrderFlow</Link>}><Suspense><VerifyText /></Suspense></Frame>;
function JoinForm() { const token = useToken(), query = useQuery({ queryKey: ["invitation", token], queryFn: () => get<{ email: string; workspace: string }>(`invitation?token=${encodeURIComponent(token)}`), retry: false }); return query.isPending ? <p role="status">One moment…</p> : query.isError ? <p role="alert">{query.error.message}</p> : <><p className="mb-5">You are invited to <b>{query.data.workspace}</b> as {query.data.email}.</p><Form path="join" button="Join" extra={{ token }} items={[{ name: "name", label: "Your name", complete: "name" }, password]} /></>; }
export function Join() { const [client] = useState(() => new QueryClient()); return <QueryClientProvider client={client}><Frame title="Welcome"><Suspense><JoinForm /></Suspense></Frame></QueryClientProvider>; }
