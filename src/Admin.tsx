import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { ArrowLeft, Check, CircleAlert, Edit3, LogOut, MapPin, Plus, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import "./admin.css";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const db = url && key ? createClient(url, key) : null;

type Section = "overview" | "vehicle_types" | "places" | "stops" | "place_stops" | "legs" | "fares" | "reports";
type Field = { name: string; label: string; type?: "text" | "number" | "textarea" | "select" | "checkbox"; required?: boolean; options?: { value: string; label: string }[] };
const sections: { id: Section; label: string; table?: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "vehicle_types", label: "Vehicle types", table: "vehicle_types" },
  { id: "places", label: "Places & landmarks", table: "places" },
  { id: "stops", label: "Transport stops", table: "stops" },
  { id: "place_stops", label: "Place ↔ stops", table: "place_stops" },
  { id: "legs", label: "Route connections", table: "legs" },
  { id: "fares", label: "Fares", table: "fares" },
  { id: "reports", label: "Community reports", table: "community_reports" }
];
const categories = ["market", "school", "hospital", "transport_hub", "mall", "hotel", "other"];
const fareTypes = [{ value: "shared_seat", label: "Shared seat" }, { value: "charter", label: "Charter" }];

function isTrycycleVehicle(name: string): boolean {
  return /tricycle|trycycle|keke/i.test(name);
}

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<"checking" | "allowed" | "denied">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [places, setPlaces] = useState<Record<string, any>[]>([]);
  const [stops, setStops] = useState<Record<string, any>[]>([]);
  const [legs, setLegs] = useState<Record<string, any>[]>([]);
  const [vehicles, setVehicles] = useState<Record<string, any>[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState<Record<string, string>>({ is_approved: "true", trycycle_allowed: "true", currency: "NGN", fare_type: "shared_seat" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!db) return;
    let mounted = true;
    db.auth.getSession().then(({ data }) => { if (mounted) setSession(data.session); });
    const { data } = db.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAccess(next ? "checking" : "denied");
      setMessage("");
    });
    return () => { mounted = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let mounted = true;
    async function checkAccess() {
      if (!db || !session) { setAccess("denied"); return; }
      setAccess("checking");
      const { data, error } = await db.from("admin_users").select("user_id").eq("user_id", session.user.id).maybeSingle();
      if (!mounted) return;
      if (error) { setAccess("denied"); setMessage(error.message); }
      else setAccess(data ? "allowed" : "denied");
    }
    void checkAccess();
    return () => { mounted = false; };
  }, [session]);

  useEffect(() => { if (session && access === "allowed") void load(); }, [session, access, section]);

  async function load() {
    if (!db) return;
    setBusy(true);
    setMessage("");
    try {
      const [vehicleResult, placeResult, stopResult, legResult] = await Promise.all([
        db.from("vehicle_types").select("id,name,min_capacity,max_capacity,sort_order").order("sort_order"),
        db.from("places").select("id,name,category,area,is_approved").order("name"),
        db.from("stops").select("id,name,area,boarding_hint,is_approved").order("name"),
        db.from("legs").select("id,from_stop_id,to_stop_id,vehicle_type_id,heading,is_approved,trycycle_allowed").order("created_at", { ascending: false })
      ]);
      for (const result of [vehicleResult, placeResult, stopResult, legResult]) if (result.error) throw result.error;
      setVehicles(vehicleResult.data || []);
      setPlaces(placeResult.data || []);
      setStops(stopResult.data || []);
      setLegs(legResult.data || []);

      if (section === "overview") {
        const tables = ["vehicle_types", "places", "stops", "place_stops", "legs", "fares", "community_reports"];
        const results = await Promise.all(tables.map(table => db!.from(table).select("*", { count: "exact", head: true })));
        const failed = results.find(result => result.error);
        if (failed?.error) throw failed.error;
        setCounts(Object.fromEntries(tables.map((table, index) => [table, results[index].count || 0])));
        setRows([]);
      } else {
        const table = sections.find(item => item.id === section)?.table;
        if (!table) return;
        let query = db.from(table).select("*");
        if (section === "vehicle_types") query = query.order("sort_order");
        else if (section !== "place_stops" && section !== "fares") query = query.order("created_at", { ascending: false });
        const result = await query.limit(200);
        if (result.error) throw result.error;
        setRows(result.data || []);
      }
    } catch (error: any) {
      setMessage(error.message || "Could not load records.");
    } finally {
      setBusy(false);
    }
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!db) return;
    setBusy(true);
    setMessage("");
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) setMessage(error.message);
    setBusy(false);
  }

  function startNew() {
    setEditingId(null);
    setForm({ is_approved: "true", trycycle_allowed: "true", currency: "NGN", fare_type: "shared_seat" });
    setMessage("");
  }

  async function startEdit(row: Record<string, any>) {
    if (section === "place_stops" || section === "reports") return;
    setEditingId(String(row.id));
    const next: Record<string, string> = {};
    Object.entries(row).forEach(([field, value]) => {
      next[field] = Array.isArray(value) ? value.join(", ") : value == null ? "" : String(value);
    });
    if (section === "places" && db) {
      const { data, error } = await db.from("place_aliases").select("alias").eq("place_id", row.id);
      if (error) setMessage(error.message);
      next.aliases = (data || []).map(item => item.alias).join(", ");
    }
    setForm(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function fields(): Field[] {
    const options = (items: Record<string, any>[], label: (item: Record<string, any>) => string) => items.map(item => ({ value: String(item.id), label: label(item) }));
    const stopOptions = options(stops, item => item.name + (item.area ? " · " + item.area : ""));
    const placeOptions = options(places, item => item.name);
    const legOptions = options(legs, item => (stops.find(stop => stop.id === item.from_stop_id)?.name || "Stop") + " → " + (stops.find(stop => stop.id === item.to_stop_id)?.name || "Stop"));
    const vehicleOptions = options(vehicles, item => item.name);
    if (section === "vehicle_types") return [
      { name: "name", label: "Vehicle name", required: true },
      { name: "min_capacity", label: "Minimum passenger capacity", type: "number", required: true },
      { name: "max_capacity", label: "Maximum passenger capacity", type: "number", required: true },
      { name: "sort_order", label: "Display order", type: "number" }
    ];
    if (section === "places") return [
      { name: "name", label: "Place / landmark name", required: true },
      { name: "category", label: "Category", type: "select", options: categories.map(value => ({ value, label: value.replaceAll("_", " ") })) },
      { name: "area", label: "Area / neighbourhood" },
      { name: "aliases", label: "Search aliases (comma separated)", type: "textarea" },
      { name: "is_approved", label: "Approved and visible to riders", type: "checkbox" }
    ];
    if (section === "stops") return [
      { name: "name", label: "Transport stop name", required: true },
      { name: "area", label: "Area / neighbourhood" },
      { name: "boarding_hint", label: "Boarding hint / nearby landmark" },
      { name: "latitude", label: "Latitude (admin only)", type: "number" },
      { name: "longitude", label: "Longitude (admin only)", type: "number" },
      { name: "is_approved", label: "Approved and visible to riders", type: "checkbox" }
    ];
    if (section === "place_stops") return [
      { name: "place_id", label: "Place / landmark", type: "select", options: placeOptions, required: true },
      { name: "stop_id", label: "Nearest transport stop", type: "select", options: stopOptions, required: true },
      { name: "walking_minutes", label: "Walking minutes", type: "number" }
    ];
    if (section === "legs") return [
      { name: "from_stop_id", label: "From stop", type: "select", options: stopOptions, required: true },
      { name: "to_stop_id", label: "To stop", type: "select", options: stopOptions, required: true },
      { name: "vehicle_type_id", label: "Vehicle type", type: "select", options: vehicleOptions, required: true },
      ...(isTrycycleVehicle(vehicles.find(item => String(item.id) === form.vehicle_type_id)?.name || "")
        ? [{ name: "trycycle_allowed", label: "Trycycle service is allowed on this route", type: "checkbox" as const }]
        : []),
      { name: "heading", label: "Vehicle destination sign / heading" },
      { name: "min_minutes", label: "Minimum travel minutes", type: "number" },
      { name: "max_minutes", label: "Maximum travel minutes", type: "number" },
      { name: "distance_km", label: "Distance (km)", type: "number" },
      { name: "landmarks", label: "Landmarks along route (comma separated)", type: "textarea" },
      { name: "is_approved", label: "Approved and visible to riders", type: "checkbox" }
    ];
    if (section === "fares") return [
      { name: "leg_id", label: "Route connection", type: "select", options: legOptions, required: true },
      { name: "vehicle_type_id", label: "Vehicle type", type: "select", options: vehicleOptions, required: true },
      { name: "fare_type", label: "Fare type", type: "select", options: fareTypes },
      { name: "min_amount", label: "Minimum fare (₦)", type: "number", required: true },
      { name: "max_amount", label: "Maximum fare (₦)", type: "number", required: true },
      { name: "currency", label: "Currency code" },
      { name: "is_approved", label: "Approved and visible to riders", type: "checkbox" }
    ];
    return [];
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!db) return;
    setBusy(true);
    setMessage("");
    try {
      const table = sections.find(item => item.id === section)?.table;
      if (!table || section === "reports") return;
      const payload: Record<string, any> = { ...form };
      delete payload.id;
      delete payload.created_at;
      if (section === "places") delete payload.aliases;
      if (section !== "fares") { delete payload.currency; delete payload.fare_type; }
      if (!["places", "stops", "legs", "fares"].includes(section)) delete payload.is_approved;
      if (section === "legs" && "landmarks" in payload) payload.landmarks = String(payload.landmarks || "").split(",").map(value => value.trim()).filter(Boolean);
      const numericFields = ["min_capacity", "max_capacity", "sort_order", "latitude", "longitude", "walking_minutes", "min_minutes", "max_minutes", "distance_km", "min_amount", "max_amount"];
      for (const field of numericFields) if (field in payload) payload[field] = payload[field] === "" ? null : Number(payload[field]);
      if ("is_approved" in payload) payload.is_approved = payload.is_approved === "true";
      if (section === "legs") {
        const selectedVehicle = vehicles.find(item => String(item.id) === String(payload.vehicle_type_id))?.name || "";
        payload.trycycle_allowed = isTrycycleVehicle(selectedVehicle) ? payload.trycycle_allowed !== "false" : true;
      }
      for (const [field, value] of Object.entries(payload)) if (value === "") payload[field] = null;

      let recordId = editingId;
      if (editingId) {
        const { error } = await db.from(table).update(payload).eq("id", editingId);
        if (error) throw error;
      } else if (section === "place_stops") {
        const { error } = await db.from(table).insert(payload);
        if (error) throw error;
      } else {
        const { data, error } = await db.from(table).insert(payload).select("id").single();
        if (error) throw error;
        recordId = data.id;
      }

      if (section === "places" && recordId) {
        const aliases = (form.aliases || "").split(",").map(value => value.trim()).filter(Boolean);
        const { error: deleteError } = await db.from("place_aliases").delete().eq("place_id", recordId);
        if (deleteError) throw deleteError;
        if (aliases.length) {
          const { error: insertError } = await db.from("place_aliases").insert(aliases.map(alias => ({ place_id: recordId, alias })));
          if (insertError) throw insertError;
        }
      }
      setForm({ is_approved: "true", currency: "NGN", fare_type: "shared_seat" });
      setEditingId(null);
      setMessage(editingId ? "Changes saved." : "Record added.");
      await load();
    } catch (error: any) {
      setMessage(error.message || "Could not save record.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Record<string, any>) {
    if (!db || !window.confirm("Delete this record? Related records may also be removed.")) return;
    const table = sections.find(item => item.id === section)?.table;
    if (!table) return;
    const query = db.from(table).delete();
    const result = section === "place_stops"
      ? await query.eq("place_id", row.place_id).eq("stop_id", row.stop_id)
      : await query.eq("id", row.id);
    if (result.error) setMessage(result.error.message);
    else { setMessage("Record deleted."); await load(); }
  }

  async function review(row: Record<string, any>, status: "approved" | "rejected") {
    if (!db) return;
    const { error } = await db.from("community_reports").update({ status }).eq("id", row.id);
    if (error) setMessage(error.message);
    else { setMessage("Report " + status + "."); await load(); }
  }

  function fieldControl(field: Field) {
    const value = form[field.name] ?? (field.type === "checkbox" ? "true" : "");
    if (field.type === "checkbox") return <label className="admin-check" key={field.name}><input type="checkbox" checked={value === "true"} onChange={event => setForm(current => ({ ...current, [field.name]: String(event.target.checked) }))} />{field.label}</label>;
    if (field.type === "select") return <label key={field.name}>{field.label}<select required={field.required} value={value} onChange={event => setForm(current => ({ ...current, [field.name]: event.target.value }))}><option value="">Choose {field.label.toLowerCase()}</option>{(field.options || []).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
    if (field.type === "textarea") return <label key={field.name}>{field.label}<textarea required={field.required} rows={3} value={value} onChange={event => setForm(current => ({ ...current, [field.name]: event.target.value }))} /></label>;
    return <label key={field.name}>{field.label}<input type={field.type || "text"} required={field.required} step={field.type === "number" ? "any" : undefined} value={value} onChange={event => setForm(current => ({ ...current, [field.name]: event.target.value }))} /></label>;
  }

  const visibleRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(row => JSON.stringify(row).toLowerCase().includes(q));
  }, [rows, filter]);

  function labelFor(row: Record<string, any>) {
    if (section === "vehicle_types" || section === "places" || section === "stops") return row.name || row.id;
    if (section === "place_stops") return (places.find(item => item.id === row.place_id)?.name || "Place") + " ↔ " + (stops.find(item => item.id === row.stop_id)?.name || "Stop");
    if (section === "legs") return (stops.find(item => item.id === row.from_stop_id)?.name || "Stop") + " → " + (stops.find(item => item.id === row.to_stop_id)?.name || "Stop");
    if (section === "fares") return "₦" + row.min_amount + "–₦" + row.max_amount + " · " + (vehicles.find(item => item.id === row.vehicle_type_id)?.name || "Vehicle");
    return String(row.report_type || "Community").replaceAll("_", " ") + " report";
  }

  function detailFor(row: Record<string, any>) {
    if (section === "reports") {
      const payload = row.payload && typeof row.payload === "object" ? JSON.stringify(row.payload) : String(row.payload || "");
      return [row.status, payload].filter(Boolean).join(" · ");
    }
    if (section === "legs") {
      const vehicleName = vehicles.find(item => item.id === row.vehicle_type_id)?.name || "";
      const trycycleStatus = isTrycycleVehicle(vehicleName) ? (row.trycycle_allowed === false ? "Trycycles banned" : "Trycycles allowed") : "";
      return [row.heading, row.min_minutes != null ? row.min_minutes + "–" + row.max_minutes + " min" : "", trycycleStatus, row.is_approved ? "Approved" : "Pending"].filter(Boolean).join(" · ");
    }
    if (section === "fares") return [row.fare_type, row.currency, row.is_approved ? "Approved" : "Pending"].filter(Boolean).join(" · ");
    if ("is_approved" in row) return row.is_approved ? "Approved · Visible to riders" : "Pending approval · Hidden from riders";
    return "";
  }

  if (!db) return <div className="admin-wrap"><div className="admin-login"><ShieldCheck /><h1>Admin setup needed</h1><p>Supabase URL and publishable key are not configured for this deployment.</p></div></div>;
  if (!session) return <div className="admin-wrap"><form className="admin-login" onSubmit={signIn}>
    <a href="/" className="admin-back"><ArrowLeft size={16} /> Back to Tayi</a><div className="admin-logo"><ShieldCheck /></div>
    <span className="admin-kicker">TAYI CONTROL ROOM</span><h1>Admin sign in</h1><p>Sign in with the administrator account created in Supabase.</p>
    <label>Email address</label><input type="email" required value={email} onChange={event => setEmail(event.target.value)} />
    <label>Password</label><input type="password" required value={password} onChange={event => setPassword(event.target.value)} />
    {message && <div className="admin-message error">{message}</div>}<button className="admin-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
  </form></div>;

  if (access === "checking") return <div className="admin-wrap"><div className="admin-login"><ShieldCheck /><h1>Checking admin access</h1><p>Verifying your account permissions…</p></div></div>;
  if (access === "denied") return <div className="admin-wrap"><div className="admin-login"><ShieldCheck /><h1>Admin access required</h1><p>This account is not on Tayi's administrator list. Ask the project owner to add your user ID to public.admin_users.</p>{message && <div className="admin-message error">{message}</div>}<button className="admin-primary" onClick={() => void db.auth.signOut()}>Sign out</button></div></div>;

  return <div className="admin-shell">
    <aside className="admin-sidebar"><a href="/" className="admin-brand"><span>t</span> tayi <small>ADMIN</small></a>
      <div className="admin-nav-label">CONTROL PANEL</div>
      {sections.map(item => <button key={item.id} className={section === item.id ? "active" : ""} onClick={() => { setSection(item.id); setFilter(""); startNew(); }}>
        {item.id === "overview" ? <ShieldCheck /> : <MapPin />}{item.label}
      </button>)}
      <div className="admin-side-bottom"><button onClick={() => void db.auth.signOut()}><LogOut /> Sign out</button><a href="/">← View rider app</a></div>
    </aside>
    <main className="admin-main">
      <header className="admin-top"><div><span className="admin-kicker">TAYI / ADMIN</span><h1>{sections.find(item => item.id === section)?.label}</h1></div><button className="admin-refresh" onClick={() => void load()}><RefreshCw size={16} /> Refresh</button></header>
      {message && <div className="admin-message"><CircleAlert size={16} />{message}<button onClick={() => setMessage("")}>×</button></div>}
      {section === "overview" ? <>
        <div className="admin-welcome"><div><span>CONTROL YOUR CITY DATA</span><h2>Keep local knowledge moving.</h2><p>Manage vehicle types, familiar places, transport stops, route connections, fares and rider submissions.</p></div><MapPin size={42} /></div>
        <div className="admin-stats">{[["Vehicle types","vehicle_types"],["Places","places"],["Stops","stops"],["Place–stop links","place_stops"],["Route connections","legs"],["Fares","fares"],["Community reports","community_reports"]].map(([label, table]) => <div key={table}><span>{label}</span><strong>{counts[table] ?? "—"}</strong></div>)}</div>
        <div className="admin-tip"><Check /><div><strong>Keep information trustworthy</strong><p>Only approve route and fare details that have been checked locally. Pending records stay hidden from riders until approved.</p></div></div>
      </> : <>
        {section !== "reports" && <section className="admin-panel">
          <div className="admin-panel-head"><div><h2>{editingId ? "Edit record" : "Add " + (section === "legs" ? "route connection" : section === "place_stops" ? "place–stop link" : section === "vehicle_types" ? "vehicle type" : section === "places" ? "place" : "transport stop")}</h2><p>Changes are saved directly to the Tayi database.</p></div></div>
          <form className="admin-form" onSubmit={save}>{fields().map(fieldControl)}
            <div className="admin-form-actions"><button className="admin-primary" disabled={busy}><Plus size={16} />{busy ? "Saving…" : editingId ? "Save changes" : "Add record"}</button>
              {editingId && <button type="button" className="admin-cancel" onClick={startNew}><X size={14} /> Cancel</button>}</div>
          </form>
        </section>}
        <section className="admin-panel"><div className="admin-panel-head"><div><h2>{section === "reports" ? "Submitted reports" : "Existing records"}</h2><p>Showing up to 200 records.</p></div><span className="admin-count">{visibleRows.length} records</span></div>
          <input className="admin-filter" aria-label="Filter records" placeholder="Search records…" value={filter} onChange={event => setFilter(event.target.value)} />
          {busy ? <p className="admin-muted">Loading…</p> : visibleRows.length === 0 ? <p className="admin-muted">No records found.</p> :
            <div className="admin-records">{visibleRows.map(row => {
              const identity = row.id || row.place_id + ":" + row.stop_id;
              return <article className="admin-record" key={identity}><div><strong>{labelFor(row)}</strong><small>{detailFor(row)}</small></div>
                {section === "reports" ? <div className="admin-actions">{row.status === "pending" && <><button onClick={() => void review(row, "approved")}><Check size={14} /> Approve</button><button onClick={() => void review(row, "rejected")}>Reject</button></>}</div> :
                  <div className="admin-actions">{section !== "place_stops" && <button onClick={() => void startEdit(row)}><Edit3 size={14} /> Edit</button>}<button className="admin-delete" onClick={() => void remove(row)}><Trash2 size={14} /> Delete</button></div>}
              </article>;
            })}</div>}
        </section>
      </>}
    </main>
  </div>;
}
