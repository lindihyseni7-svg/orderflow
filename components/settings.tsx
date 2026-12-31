"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Role } from "@/server/auth";
import { call, get, Refused } from "./api";
import { date } from "./format";
import { Page, useMe } from "./shell";
import { Bones, Button, Dialog, Field, Panel, Trouble, useToast } from "./ui";

const values = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); return Object.fromEntries(new FormData(event.currentTarget)); };
const fieldsOf = (error: Error | null) => (error instanceof Refused ? error.fields : {});
const General = ({ error }: { error: Error | null }) => (error && Object.keys(fieldsOf(error)).length === 0 ? <p role="alert" className="text-sm text-red">{error.message}</p> : null);
const roles: Record<Role, string> = { ADMIN: "Admin: everything, also people and settings", STAFF: "Staff: orders, goods and deliveries", VIEWER: "Viewer: looks and exports" };

/** A secret that is shown once. */
function Secret({ title, text, children, onClose }: { title: string; text: string; children: ReactNode; onClose: () => void }) {
  const toast = useToast();
  return <Dialog title={title} onClose={onClose}><p>{children}</p><p className="num rounded-md bg-ground p-3 text-sm break-all select-all">{text}</p><div className="flex justify-end gap-3"><Button onClick={() => { navigator.clipboard.writeText(text).then(() => toast("Copied."), () => toast("Please mark the text and copy it by hand.", true)); }}><Copy size={16} aria-hidden />Copy</Button><Button look="main" onClick={onClose}>Done</Button></div></Dialog>;
}

function Company() {
  const me = useMe(), router = useRouter(), toast = useToast(), isAdmin = me.role === "ADMIN";
  const save = useMutation({ mutationFn: (body: object) => call("PATCH", "workspace", body), onSuccess: () => { toast("Saved."); router.refresh(); } }), fields = fieldsOf(save.error);
  return <Panel title="Shop"><form className="grid gap-4 p-5" noValidate onSubmit={(event) => { const form = values(event); save.mutate({ ...form, autoConfirm: form.autoConfirm === "on" }); }}>
    <Field label="Name" error={fields.name} hint="It stands below the letters to your customers.">{(props) => <input {...props} name="name" defaultValue={me.workspace} disabled={!isAdmin} className="field" />}</Field>
    <label className="flex items-start gap-3 rounded-md border border-line p-4"><input type="checkbox" name="autoConfirm" defaultChecked={me.autoConfirm} disabled={!isAdmin} className="mt-1 size-4.5 accent-blue" /><span><b className="block">Confirm by itself</b><span className="text-sm text-soft">An order is confirmed and its goods are reserved in the moment it comes in, if everything is there. Without this, a person confirms each one.</span></span></label>
    <Field label="A purchase should last for" error={fields.coverDays} hint="Days. It is used for what to buy.">{(props) => <input {...props} name="coverDays" inputMode="numeric" defaultValue={me.coverDays} disabled={!isAdmin} className="field num" />}</Field>
    <General error={save.error} />{isAdmin && <Button type="submit" look="main" busy={save.isPending} className="justify-self-start">Save</Button>}
  </form></Panel>;
}

type People = { people: { id: string; name: string; email: string; role: Role; createdAt: string }[]; invited: { email: string; role: Role; expiresAt: string }[] };
function PeoplePanel() {
  const me = useMe(), client = useQueryClient(), toast = useToast(), isAdmin = me.role === "ADMIN", [isOpen, setOpen] = useState(false), [link, setLink] = useState<{ title: string; url: string } | null>(null), [leaving, setLeaving] = useState<People["people"][number] | null>(null);
  const query = useQuery({ queryKey: ["people"], queryFn: () => get<People>("people") }), again = () => client.invalidateQueries({ queryKey: ["people"] }), bad = (error: Error) => { toast(error.message, true); void again(); };
  const invite = useMutation({ mutationFn: (body: object) => call<{ url: string; isSent: boolean }>("POST", "people", body), onSuccess: ({ url, isSent }) => { setOpen(false); void again(); if (isSent) toast("The invitation was sent."); else setLink({ title: "Invitation", url }); } }), fields = fieldsOf(invite.error);
  const change = useMutation({ mutationFn: ({ id, role }: { id: string; role: string }) => call("PATCH", `people/${id}`, { role }), onSuccess: () => { toast("Saved."); void again(); }, onError: bad });
  const remove = useMutation({ mutationFn: (id: string) => call("DELETE", `people/${id}`), onSuccess: () => { setLeaving(null); toast("Removed."); void again(); }, onError: bad });
  const reset = useMutation({ mutationFn: (id: string) => call<{ url: string }>("POST", `people/${id}/reset`), onSuccess: ({ url }) => setLink({ title: "Link to a new password", url }), onError: bad });
  return <Panel title="People" action={isAdmin && <Button small onClick={() => setOpen(true)}><UserPlus size={16} aria-hidden />Invite</Button>}>
    {query.isPending ? <Bones rows={3} /> : query.isError ? <Trouble error={query.error} /> : <ul className="divide-y divide-line">{query.data.people.map((one) => <li key={one.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="min-w-40 flex-1"><b className="font-bold">{one.name}</b>{one.id === me.id && " (you)"}<span className="block truncate text-[13px] text-soft">{one.email.endsWith("@demo.invalid") ? "Made up for the demo" : one.email}</span></span><select aria-label={`Role of ${one.name}`} value={one.role} disabled={!isAdmin || change.isPending} onChange={(event) => change.mutate({ id: one.id, role: event.target.value })} className="field w-auto"><option value="ADMIN">Admin</option><option value="STAFF">Staff</option><option value="VIEWER">Viewer</option></select>{isAdmin && one.id !== me.id && <span className="flex">{!me.isDemo && <Button look="quiet" small aria-label={`New password for ${one.name}`} title="Make a link to a new password" onClick={() => reset.mutate(one.id)}><KeyRound size={16} aria-hidden /></Button>}<Button look="quiet" small aria-label={`Remove ${one.name}`} title="Remove" onClick={() => setLeaving(one)}><Trash2 size={16} aria-hidden /></Button></span>}</li>)}{query.data.invited.map((one) => <li key={one.email} className="px-5 py-3 text-soft">{one.email} is invited until {date(one.expiresAt)}</li>)}</ul>}
    {isOpen && <Dialog title="Invite somebody" onClose={() => setOpen(false)}><form className="grid gap-4" noValidate onSubmit={(event) => invite.mutate(values(event))}><Field label="E-mail" error={fields.email}>{(props) => <input {...props} name="email" type="email" autoComplete="off" className="field" />}</Field><Field label="Role">{(props) => <select {...props} name="role" defaultValue="STAFF" className="field">{Object.entries(roles).map(([role, text]) => <option key={role} value={role}>{text}</option>)}</select>}</Field><General error={invite.error} /><div className="flex justify-end gap-3"><Button onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" look="main" busy={invite.isPending}>Invite</Button></div></form></Dialog>}
    {link && <Secret title={link.title} text={link.url} onClose={() => setLink(null)}>No e-mail was sent. Give this link to the person yourself. It works once and is shown only now.</Secret>}
    {leaving && <Dialog title={`Remove ${leaving.name}?`} onClose={() => setLeaving(null)}><p>{leaving.name} can’t log in any more. What they did stays in the history.</p><div className="flex justify-end gap-3"><Button onClick={() => setLeaving(null)}>Cancel</Button><Button look="danger" busy={remove.isPending} onClick={() => remove.mutate(leaving.id)}>Remove</Button></div></Dialog>}
  </Panel>;
}

const never = () => () => undefined;
function Keys() {
  const origin = useSyncExternalStore(never, () => location.origin, () => "");
  const client = useQueryClient(), toast = useToast(), [secret, setSecret] = useState<string | null>(null), query = useQuery({ queryKey: ["keys"], queryFn: () => get<{ id: string; name: string; start: string; lastUsedAt: string | null; createdAt: string }[]>("keys") }), again = () => client.invalidateQueries({ queryKey: ["keys"] });
  const make = useMutation({ mutationFn: (body: object) => call<{ key: string }>("POST", "keys", body), onSuccess: ({ key }) => { setSecret(key); void again(); } }), remove = useMutation({ mutationFn: (id: string) => call("DELETE", `keys/${id}`), onSuccess: () => { toast("Deleted. Programs with this key are locked out."); void again(); }, onError: (error) => toast(error.message, true) });
  return <Panel title="API keys"><div className="grid gap-4 p-5"><p className="text-soft">Your online shop can send its orders by itself. When it sends one twice, it still exists only once:</p><pre tabIndex={0} aria-label="Example" className="overflow-x-auto rounded-md bg-ink p-4 text-[13px] text-white">{`curl -H "Authorization: Bearer of_…" \\
  -H "Content-Type: application/json" \\
  -d '{"externalId": "5001",
       "customer": {"name": "Ana", "email": "ana@example.com"},
       "items": [{"sku": "MUG-01", "quantity": 2}]}' \\
  ${origin}/api/orders`}</pre>
    {query.isPending ? <Bones rows={2} /> : query.isError ? <Trouble error={query.error} /> : query.data.length > 0 && <ul className="divide-y divide-line border-y border-line">{query.data.map((key) => <li key={key.id} className="flex items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><b className="font-bold">{key.name}</b> <span className="num text-soft">{key.start}…</span><span className="block text-[13px] text-soft">{key.lastUsedAt ? `Used ${date(key.lastUsedAt)}` : "Never used"}</span></span><Button look="quiet" small aria-label={`Delete ${key.name}`} onClick={() => remove.mutate(key.id)}><Trash2 size={16} aria-hidden /></Button></li>)}</ul>}
    <form className="flex items-end gap-3" noValidate onSubmit={(event) => { make.mutate(values(event)); event.currentTarget.reset(); }}><div className="flex-1"><Field label="Name of the program" error={fieldsOf(make.error).name}>{(props) => <input {...props} name="name" className="field" />}</Field></div><Button type="submit" busy={make.isPending}>Make a key</Button></form><General error={make.error} /></div>
    {secret && <Secret title="Your new key" text={secret} onClose={() => setSecret(null)}>Copy it now. Only its fingerprint is stored, so it can’t be shown again.</Secret>}
  </Panel>;
}

function Profile() {
  const me = useMe(), router = useRouter(), toast = useToast(), name = useMutation({ mutationFn: (body: object) => call("PATCH", "me", body), onSuccess: () => { toast("Saved."); router.refresh(); } }), password = useMutation({ mutationFn: (body: object) => call("POST", "me/password", body), onSuccess: () => toast("Saved. All other devices are logged out.") }), fields = fieldsOf(password.error);
  return <Panel title="You"><div className="grid gap-6 p-5">
    <form className="flex items-end gap-3" noValidate onSubmit={(event) => name.mutate(values(event))}><div className="flex-1"><Field label="Your name" error={fieldsOf(name.error).name}>{(props) => <input {...props} name="name" defaultValue={me.name} autoComplete="name" className="field" />}</Field></div><Button type="submit" busy={name.isPending}>Save</Button></form>
    {!me.isDemo && <form className="grid gap-4 border-t border-line pt-5" noValidate onSubmit={(event) => { password.mutate(values(event)); event.currentTarget.reset(); }}><input type="hidden" autoComplete="username" value={me.email} readOnly /><Field label="Password now" error={fields.now}>{(props) => <input {...props} name="now" type="password" autoComplete="current-password" className="field" />}</Field><Field label="New password" error={fields.password} hint="At least 10 letters.">{(props) => <input {...props} name="password" type="password" autoComplete="new-password" className="field" />}</Field><General error={password.error} /><Button type="submit" busy={password.isPending} className="justify-self-start">Change the password</Button></form>}
  </div></Panel>;
}

export function Settings() {
  const me = useMe();
  return <Page title="Settings"><div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2"><div className="grid gap-4"><Company key={`${me.workspace}${me.autoConfirm}${me.coverDays}`} /><Profile key={me.name} /></div><div className="grid gap-4"><PeoplePanel />{me.role === "ADMIN" && <Keys />}</div></div></Page>;
}
