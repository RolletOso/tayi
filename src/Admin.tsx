import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { ArrowLeft, Check, CircleAlert, Edit3, LogOut, MapPin, Plus, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import "./admin.css";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const db = url && key ? createClient(url, key) : null;

type Section = "overview" | "cities" | "vehicle_types" | "places" | "stops" | "place_stops" | "legs" | "fares" | "reports";
type Field = { name: string; label: string; type?: "text" | "number" | "textarea" | "select" | "checkbox"; required?: boolean; options?: { value: string; label: string }[] };
const sections: { id: Section; label: string; table?: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "cities", label: "Cities", table: "cities" },
  { id: "vehicle_types", label: "Vehicle types", table: "vehicle_types" },
  { id: "places", label: "Places", table: "places" },
  { id: "stops", label: "Transport stops", table: "stops" },
  { id: "place_stops", label: "Place ↔ stops", table: "place_stops" },
  { id: "legs", label: "Route connections", table: "legs" },
  { id: "fares", label: "Fares", table: "fares" },
  { id: "reports", label: "Community reports", table: "reports" }
];
const categories = ["market", "school", "hospital", "transport_hub", "mall", "hotel", "other"];
const fareTypes = [{ value: "shared_seat", label: "Shared seat" }, { value: "charter", label: "Charter" }];

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<"checking" | "allowed" | "denied">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [cities, setCities] = useState<Record<string, any>[]>([]);
  const [places, setPlaces] = useState<Record<string, any>[]>([]);
  const [stops, setStops] = useState<Record<string, any>[]>([]);
  const [legs, setLegs] = useState<Record<string, any>[]>([]);
  const [vehicles, setVehicles] = useState<Record<string, any>[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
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
    checkAccess();
    return () => { mounted = false; };
  }, [session]);

  useEffect(() => { if (session && access === "allowed") void load(); }, [session, access, section]);

  async function load() {
    if (!db) return;
    setBusy(true);
    setMessage("");
    try {
      const [cityResult, vehicleResult, placeResult, stopResult, legResult] = await Promise.all([
        db.from("cities").select("id,name,state,country,is_active").order("name"),
        db.from("vehicle_types").select("id,label,min_capacity,max_capacity,sort_order").order("sort_order"),
        db.from("places").select("id,city_id,name,category,aliases,is_active").order("name"),
        db.from("stops").select("id,city_id,name,area,landmark,aliases,is_active").order("name"),
        db.from("legs").select("id,city_id,from_stop_id,to_stop_id,heading_label,is_active").order("created_at", { ascending: false })
      ]);
      for (const result of [cityResult, vehicleResult, placeResult, stopResult, legResult]) if (result.error) throw result.error;
      setCities(cityResult.data || []);
      setVehicles(vehicleResult.data || []);
      setPlaces(placeResult.data || []);
      setStops(stopResult.data || []);
      setLegs(legResult.data || []);

      if (section === "overview") {
        const tables = ["cities", "vehicle_types", "places", "stops", "place_stops", "legs", "fares", "reports"];
        const results = await Promise.all(tables.map(table => db!.from(table).select("id", { count: "exact", head: true })));
        const failed = results.find(result => result.error);
        if (failed?.error) throw failed.error;
        setCounts(Object.fromEntries(tables.map((table, index) => [table, results[index].count || 0])));
        setRows([]);
      } else {
        const table = sections.find(item => item.id === section)?.table;
        if (!table) return;
        let query = db.from(table).select("*");
        if (section === "cities") query = query.order("name");
        else if (section === "vehicle_types") query = query.order("sort_order");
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

  function startNew() { setEditingId(null); setForm({ is_active: "true", country: "Nigeria", currency: "NGN", fare_type: "shared_seat" }); setMessage(""); }
  function startEdit(row: Record<string, any>) {
    if (section === "place_stops" || section === "reports") return;
    setEditingId(String(row.id));
    const next: Record<string, string> = {};
    Object.entries(row).forEach(([field, value]) => {
      next[field] = Array.isArray(value) ? value.join(", ") : value == null ? "" : String(value);
    });
    setForm(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function fields(): Field[] {
    const options = (items: Record<string, any>[], label: (item: Record<string, any>) => string) => items.map(item => ({ value: String(item.id), label: label(item) }));
    const cityOptions = options(cities, item => item.name + " (" + item.state + ")");
    const stopOptions = options(stops, item => item.name + (item.area ? " · " + item.area : ""));
    const placeOptions = options(places, item => item.name);
    const legOptions = options(legs, item => (stops.find(stop => stop.id === item.from_stop_id)?.name || "Stop") + " → " + (stops.find(stop => stop.id === item.to_stop_id)?.name || "Stop"));
    const vehicleOptions = options(vehicles, item => item.label);
    if (section === "cities") return [
      { name: "name", label: "City name", required: true }, { name: "state", label: "State / region", required: true },
      { name: "country", label: "Country", required: true }, { name: "slug", label: "URL slug", required: true },
      { name: "is_active", label: "Published", type: "checkbox" }
    ];
    if (section === "vehicle_types") return [
      { name: "id", label: "Vehicle ID (e.g. keke_bus)", required: true }, { name: "label", label: "Display name", required: true },
      { name: "min_capacity", label: "Minimum capacity", type: "number", required: true }, { name: "max_capacity", label: "Maximum capacity", type: "number", required: true },
      { name: "sort_order", label: "Display order", type: "number" }
    ];
    if (section === "places") return [
      { name: "city_id", label: "City", type: "select", options: cityOptions, required: true },
      { name: "name", label: "Place name", required: true },
      { name: "category", label: "Category", type: "select", options: categories.map(value => ({ value, label: value.replaceAll("_", " ") })) },
      { name: "aliases", label: "Search aliases (comma separated)", type: "textarea" },
      { name: "is_active", label: "Published", type: "checkbox" }
    ];
    if (section === "stops") return [
      { name: "city_id", label: "City", type: "select", options: cityOptions, required: true },
      { name: "name", label: "Stop name", required: true }, { name: "area", label: "Area / neighbourhood" },
      { name: "landmark", label: "Nearby landmark / boarding hint" }, { name: "aliases", label: "Search aliases (comma separated)", type: "textarea" },
      { name: "latitude", label: "Latitude (admin only)", type: "number" }, { name: "longitude", label: "Longitude (admin only)", type: "number" },
      { name: "is_active", label: "Published", type: "checkbox" }
    ];
    if (section === "place_stops") return [
      { name: "place_id", label: "Place", type: "select", options: placeOptions, required: true },
      { name: "stop_id", label: "Nearest transport stop", type: "select", options: stopOptions, required: true },
      { name: "walking_minutes_min", label: "Minimum walking minutes", type: "number" },
      { name: "walking_minutes_max", label: "Maximum walking minutes", type: "number" },
      { name: "is_primary", label: "Primary stop for this place", type: "checkbox" }
    ];
    if (section === "legs") return [
      { name: "city_id", label: "City", type: "select", options: cityOptions, required: true },
      { name: "from_stop_id", label: "From stop", type: "select", options: stopOptions, required: true },
      { name: "to_stop_id", label: "To stop", type: "select", options: stopOptions, required: true },
      { name: "heading_label", label: "Vehicle destination sign / heading" },
      { name: "boarding_hint", label: "Where to board" }, { name: "dropoff_hint", label: "Where to get down" },
      { name: "minutes_min", label: "Minimum travel minutes", type: "number" },
      { name: "minutes_max", label: "Maximum travel minutes", type: "number" },
      { name: "distance_km", label: "Distance (km)", type: "number" },
      { name: "landmarks", label: "Landmarks along route (comma separated)", type: "textarea" },
      { name: "is_active", label: "Published", type: "checkbox" }
    ];
    if (section === "fares") return [
      { name: "leg_id", label: "Route connection", type: "select", options: legOptions, required: true },
      { name: "vehicle_type_id", label: "Vehicle type", type: "select", options: vehicleOptions, required: true },
      { name: "fare_type", label: "Fare type", type: "select", options: fareTypes },
      { name: "amount_min", label: "Minimum fare (₦)", type: "number", required: true },
      { name: "amount_max", label: "Maximum fare (₦)", type: "number", required: true },
      { name: "currency", label: "Currency code" }, { name: "is_active", label: "Published", type: "checkbox" }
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
      if (section === "vehicle_types" && editingId) delete payload.id;
      if (section === "places" || section === "stops" || section === "legs") {
        for (const field of ["aliases", "landmarks"]) {
          if (field in payload) payload[field] = String(payload[field] || "").split(",").map(value => value.trim()).filter(Boolean);
        }
      }
      const numericFields = ["min_capacity", "max_capacity", "sort_order", "latitude", "longitude", "walking_minutes_min", "walking_minutes_max", "minutes_min", "minutes_max", "distance_km", "amount_min", "amount_max"];
      for (const field of numericFields) if (field in payload) payload[field] = payload[field] === "" ? null : Number(payload[field]);
      for (const field of ["is_active", "is_primary"]) if (field in payload) payload[field] = payload[field] === "true";
      for (const [field, value] of Object.entries(payload)) if (value === "") payload[field] = null;

      if (editingId) {
        const keyField = section === "vehicle_types" ? "id" : "id";
        const { error } = await db.from(table).update(payload).eq(keyField, editingId);
        if (error) throw error;
      } else {
        const { error } = await db.from(table).insert(payload);
        if (error) throw error;
      }
      setForm({});
      setEditingId(null);
      setMessage(editingId ? "Changes saved." : "Record added.");
      await load();
    } catch (error: any) {
      setMessage(error.message || "Could not save record.");
    } finally { setBusy(false); }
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
    if (!db || !session) return;
    const { error } = await db.from("reports").update({ status, reviewed_at: new Date().toISOString(), reviewed_by: session.user.id }).eq("id", row.id);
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
    if (section === "cities" || section === "vehicle_types" || section === "places" || section === "stops") return row.name || row.label || row.id;
    if (section === "place_stops") return (places.find(item => item.id === row.place_id)?.name || "Place") + " ↔ " + (stops.find(item => item.id === row.stop_id)?.name || "Stop");
    if (section === "legs") return (stops.find(item => item.id === row.from_stop_id)?.name || "Stop") + " → " + (stops.find(item => item.id === row.to_stop_id)?.name || "Stop");
    if (section === "fares") return "₦" + row.amount_min + "–₦" + row.amount_max + " · " + (vehicles.find(item => item.id === row.vehicle_type_id)?.label || "Vehicle");
    return row.report_type.replaceAll("_", " ") + " report";
  }
  function detailFor(row: Record<string, any>) {
    if (section === "reports") return [row.status, row.note, row.suggestion, row.place_name, row.stop_name, row.amount ? "₦" + row.amount : ""].filter(Boolean).join(" · ");
    if (section === "legs") return [row.heading_label, row.minutes_min != null ? row.minutes_min + "–" + row.minutes_max + " min" : "", row.is_active ? "Published" : "Hidden"].filter(Boolean).join(" · ");
    if (section === "fares") return [row.fare_type, row.currency, row.is_active ? "Published" : "Hidden"].filter(Boolean).join(" · ");
    if ("is_active" in row) return row.is_active ? "Published" : "Hidden";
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
  if (access === "denied") return <div className="admin-wrap"><div className="admin-login"><ShieldCheck /><h1>Admin access required</h1><p>This account is not on Tayi's administrator list. Ask the project owner to add your user ID to public.admin_users.</p>{message && <div className="admin-message error">{message}</div>}<button className="admin-primary" onClick={() => db.auth.signOut()}>Sign out</button></div></div>;

  return <div className="admin-shell">
    <aside className="admin-sidebar"><a href="/" className="admin-brand"><span>t</span> tayi <small>ADMIN</small></a>
      <div className="admin-nav-label">CONTROL PANEL</div>
      {sections.map(item => <button key={item.id} className={section === item.id ? "active" : ""} onClick={() => { setSection(item.id); setFilter(""); startNew(); }}>
        {item.id === "overview" ? <ShieldCheck /> : <MapPin />}{item.label}
      </button>)}
      <div className="admin-side-bottom"><button onClick={() => db.auth.signOut()}><LogOut /> Sign out</button><a href="/">← View rider app</a></div>
    </aside>
    <main className="admin-main">
      <header className="admin-top"><div><span className="admin-kicker">TAYI / ADMIN</span><h1>{sections.find(item => item.id === section)?.label}</h1></div><button className="admin-refresh" onClick={() => void load()}><RefreshCw size={16} /> Refresh</button></header>
      {message && <div className="admin-message"><CircleAlert size={16} />{message}<button onClick={() => setMessage("")}>×</button></div>}
      {section === "overview" ? <>
        <div className="admin-welcome"><div><span>CONTROL YOUR CITY DATA</span><h2>Keep local knowledge moving.</h2><p>Manage cities, familiar places, transport stops, routes, fares and community submissions.</p></div><MapPin size={42} /></div>
        <div className="admin-stats">{[["Cities","cities"],["Vehicle types","vehicle_types"],["Places","places"],["Stops","stops"],["Route connections","legs"],["Fares","fares"],["Place–stop links","place_stops"],["Community reports","reports"]].map(([label, table]) => <div key={table}><span>{label}</span><strong>{counts[table] ?? "—"}</strong></div>)}</div>
        <div className="admin-tip"><Check /><div><strong>Keep information trustworthy</strong><p>Only publish route and fare details that have been checked locally. Inactive records remain in the database but are hidden from the public app.</p></div></div>
      </> : <>
        {section !== "reports" && <section className="admin-panel">
          <div className="admin-panel-head"><div><h2>{editingId ? "Edit record" : "Add " + (section === "legs" ? "route connection" : section === "place_stops" ? "place–stop link" : section === "vehicle_types" ? "vehicle type" : section.slice(0, -1))}</h2><p>Changes are saved directly to the Tayi database.</p></div></div>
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
                  <div className="admin-actions">{section !== "place_stops" && <button onClick={() => startEdit(row)}><Edit3 size={14} /> Edit</button>}<button className="admin-delete" onClick={() => void remove(row)}><Trash2 size={14} /> Delete</button></div>}
              </article>;
            })}</div>}
        </section>
      </>}
    </main>
  </div>;
}
