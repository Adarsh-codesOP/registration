import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { createAdminClient } from "@/lib/supabase/admin"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import SubmitButton from "@/components/submit-button"

export default async function AdminPage() {
  const isAuthed = await getIsAuthed()
  if (!isAuthed) return <LoginForm />
  const { pending, approved, settings } = await getData()
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 space-y-10">
      <h1 className="text-2xl font-semibold">Admin — XL Pro</h1>

      <Card className="bg-card border border-border/60">
        <CardHeader>
          <CardTitle>Pending Registrations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {pending.length === 0 && <p className="text-sm text-muted-foreground">No pending registrations.</p>}
          {pending.map((r: any) => (
            <div key={r.id} className="rounded-md border border-border p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium">
                    {r.team_name}{" "}
                    <span className="text-muted-foreground">
                      ({r.theme}, {r.team_size})
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Amount ₹{r.amount} · TXN {r.txn_id}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Members:{" "}
                    {r.members?.map((m: any, i: number) => `${i === 0 ? "Leader" : "Member"}: ${m.name}`).join(", ")}
                  </p>
                  {r.payment_proof_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.payment_proof_url || "/placeholder.svg"}
                      alt="Payment proof"
                      className="mt-2 h-40 w-auto rounded border border-border"
                    />
                  )}
                </div>
                <form action={approveRegistration}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton
                    idleLabel="Approve"
                    pendingLabel="Approving..."
                    successTitle="Approved"
                    successDesc="The registration has been approved."
                  />
                </form>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="bg-card border border-border/60">
        <CardHeader>
          <CardTitle>Approved Members</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {approved.length === 0 && <p className="text-sm text-muted-foreground">No approved entries yet.</p>}
          {approved.map((r: any) => (
            <div key={r.id} className="rounded-md border border-border p-4">
              <p className="font-medium">
                {r.team_name}{" "}
                <span className="text-muted-foreground">
                  ({r.theme}, {r.team_size})
                </span>
              </p>
              <p className="text-xs text-muted-foreground">Approved at: {new Date(r.approved_at).toLocaleString()}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="bg-card border border-border/60">
        <CardHeader>
          <CardTitle>Event & Payment Settings</CardTitle>
        </CardHeader>
        <CardContent>
          <SettingsForm settings={settings} />
        </CardContent>
      </Card>
    </main>
  )
}

async function getIsAuthed() {
  const c = await cookies()
  return c.get("admin_session")?.value === "ok"
}

async function getData() {
  const supabase = createAdminClient()
  // settings
  const { data: settingsRows, error: settingsErr } = await supabase.from("settings").select("*")
  const settings = settingsErr
    ? {}
    : (settingsRows || []).reduce((acc: any, row: any) => ({ ...acc, [row.key]: row.value }), {})

  // pending registrations
  const { data: pending, error: regErr } = await supabase
    .from("registrations")
    .select("*")
    .eq("status", "unapproved")
    .order("created_at", { ascending: true })

  // approved
  const { data: approved, error: apprErr } = await supabase
    .from("approved_members")
    .select("*")
    .order("approved_at", { ascending: false })

  return {
    settings,
    pending: regErr ? [] : pending || [],
    approved: apprErr ? [] : approved || [],
  }
}

async function approveRegistration(formData: FormData) {
  "use server"
  const c = await cookies()
  if (c.get("admin_session")?.value !== "ok") return
  const id = String(formData.get("id") || "")
  if (!id) return
  const supabase = createAdminClient()

  const { data: row } = await supabase.from("registrations").select("*").eq("id", id).single()
  if (!row) return
  const insert = await supabase.from("approved_members").insert({
    team_name: row.team_name,
    theme: row.theme,
    team_size: row.team_size,
    members: row.members,
    amount: row.amount,
    txn_id: row.txn_id,
    payment_proof_url: row.payment_proof_url,
    event_code: row.event_code,
  })
  if (!insert.error) {
    await supabase.from("registrations").delete().eq("id", id)
  }
  revalidatePath("/admin007")
}

function LoginForm() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle>Admin Login</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={login} className="space-y-4">
            <div>
              <Label htmlFor="u">Username</Label>
              <Input id="u" name="u" />
            </div>
            <div>
              <Label htmlFor="p">Password</Label>
              <Input id="p" name="p" type="password" />
            </div>
            <Button type="submit" className="w-full">
              Login
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}

async function login(formData: FormData) {
  "use server"
  const u = String(formData.get("u") || "")
  const p = String(formData.get("p") || "")
  if (u === process.env.ADMIN_USER && p === process.env.ADMIN_PASS) {
    const c = await cookies()
    c.set("admin_session", "ok", {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 8, // 8 hours
    })
  }
  revalidatePath("/admin007")
}

function SettingsForm({ settings }: { settings: any }) {
  return (
    <form action={saveSettings} className="grid md:grid-cols-2 gap-4">
      <div className="md:col-span-2">
        <Label htmlFor="event_title">Event Title</Label>
        <Input id="event_title" name="event_title" defaultValue={settings.event_title || "Codeathon 2.0"} />
      </div>
      <div className="md:col-span-2">
        <Label htmlFor="event_description">Event Description</Label>
        <Textarea id="event_description" name="event_description" defaultValue={settings.event_description || ""} />
      </div>
      <div>
        <Label htmlFor="event_video_url">Event Video URL</Label>
        <Input id="event_video_url" name="event_video_url" defaultValue={settings.event_video_url || ""} />
      </div>
      <div>
        <Label htmlFor="payment_qr_url">Payment QR Image URL</Label>
        <Input id="payment_qr_url" name="payment_qr_url" defaultValue={settings.payment_qr_url || ""} />
      </div>
      <div>
        <Label htmlFor="payable_per_member">Payable Per Member (₹)</Label>
        <Input
          id="payable_per_member"
          name="payable_per_member"
          type="number"
          defaultValue={settings.payable_per_member ?? 60}
        />
      </div>
      <div className="md:col-span-2 flex justify-end">
        <SubmitButton
          idleLabel="Save Settings"
          pendingLabel="Saving..."
          successTitle="Saved"
          successDesc="Settings updated successfully."
        />
      </div>
    </form>
  )
}

async function saveSettings(formData: FormData) {
  "use server"
  const c = await cookies()
  if (c.get("admin_session")?.value !== "ok") return
  const supabase = createAdminClient()

  const upserts = [
    { key: "event_title", value: formData.get("event_title") },
    { key: "event_description", value: formData.get("event_description") },
    { key: "event_video_url", value: formData.get("event_video_url") },
    { key: "payment_qr_url", value: formData.get("payment_qr_url") },
    { key: "payable_per_member", value: Number(formData.get("payable_per_member") || 60) },
  ]
  for (const row of upserts) {
    await supabase.from("settings").upsert({ key: row.key, value: row.value }, { onConflict: "key" })
  }
  revalidatePath("/admin007")
}
