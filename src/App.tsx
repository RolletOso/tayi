import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ArrowUpDown, Bus, Check, Clock3, Compass, Info, MapPin, Navigation, Plus, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import { fetchLiveNetwork, type LiveNetwork } from "./liveData";
import { supabase } from "./supabaseClient";
import { findTrips, rankTrips } from "./routing";
import type { Stop, Trip, VehicleType } from "./types";

type Tab = "trip" | "fares";
const tripStyles = ["Cheapest", "Fastest", "Fewest changes", "Easiest for visitors", "Better at night"];

function formatNaira(value: number): string {
  return "₦" + Math.round(value).toLocaleString("en-NG");
}

function normalizeLocation(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(
        previous[column] + 1,
        previous[column - 1] + 1,
        diagonal + (left[row - 1] === right[column - 1] ? 0 : 1)
      );
      diagonal = above;
    }
  }
  return previous[right.length];
}

type LocationSuggestion = { stop: Stop; score: number; matchedLabel: string };

function scoreLocationLabel(query: string, label: string): number {
  const normalized = normalizeLocation(label);
  if (!normalized) return Number.POSITIVE_INFINITY;
  if (normalized === query) return 0;
  if (normalized.startsWith(query)) return 1;
  if (normalized.includes(query)) return 2;

  const queryWords = query.split(" ");
  const labelWords = normalized.split(" ");
  let total = 0;
  for (const queryWord of queryWords) {
    let best = Number.POSITIVE_INFINITY;
    for (const labelWord of labelWords) {
      if (labelWord === queryWord) best = Math.min(best, 0);
      else if (labelWord.startsWith(queryWord)) best = Math.min(best, 1);
      else {
        const allowedDistance = Math.min(2, Math.max(1, Math.floor(queryWord.length * 0.25)));
        const prefix = labelWord.slice(0, queryWord.length);
        const distanceToPrefix = editDistance(queryWord, prefix);
        if (distanceToPrefix <= allowedDistance) best = Math.min(best, 3 + distanceToPrefix);
        if (Math.abs(labelWord.length - queryWord.length) <= allowedDistance) {
          const distance = editDistance(queryWord, labelWord);
          if (distance <= allowedDistance) best = Math.min(best, 3 + distance);
        }
      }
    }
    if (!Number.isFinite(best)) return Number.POSITIVE_INFINITY;
    total += best;
  }
  return 4 + total;
}

function getLocationSuggestions(availableStops: Stop[], value: string): LocationSuggestion[] {
  const query = normalizeLocation(value);
  if (query.length < 2) return [];
  return availableStops
    .map((stop) => {
      const labels = [stop.name, ...stop.aliases];
      const best = labels
        .map((matchedLabel) => ({ matchedLabel, score: scoreLocationLabel(query, matchedLabel) }))
        .sort((a, b) => a.score - b.score)[0];
      return { stop, ...best };
    })
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || a.stop.name.localeCompare(b.stop.name))
    .slice(0, 7);
}

function resolveAvailableStop(availableStops: Stop[], value: string): Stop | undefined {
  const suggestions = getLocationSuggestions(availableStops, value);
  if (!suggestions.length) return undefined;
  const [best, second] = suggestions;
  // Accept a typo automatically only when the best match is clearly distinct.
  if (best.score <= 2 || !second || second.score - best.score >= 2) return best.stop;
  return undefined;
}

function formatMinutes(range: [number | null, number | null]): string {
  const [minimum, maximum] = range;
  if (minimum == null || maximum == null) return "Time not published";
  return minimum === maximum ? `${minimum} min` : `${minimum}–${maximum} min`;
}

function formatConfirmedDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

export default function App() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [style, setStyle] = useState("Cheapest");
  const [tab, setTab] = useState<Tab>("trip");
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<Trip | null>(null);
  const [notice, setNotice] = useState("");
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [vehicle, setVehicle] = useState<VehicleType>("Normal Bus");
  const [note, setNote] = useState("");
  const [network, setNetwork] = useState<LiveNetwork | null>(null);
  const [networkState, setNetworkState] = useState<"loading" | "live" | "empty" | "error">(
    supabase ? "loading" : "error"
  );

  useEffect(() => {
    if (!supabase) {
      setNetworkState("error");
      return;
    }
    let active = true;
    fetchLiveNetwork(supabase)
      .then((data) => {
        if (!active) return;
        setNetwork(data);
        setVehicle(Object.keys(data.vehicleInfo)[0] || "Normal Bus");
        setFrom((current) => current ? resolveAvailableStop(data.stops, current)?.name || current : "");
        setTo((current) => current ? resolveAvailableStop(data.stops, current)?.name || current : "");
        setNetworkState(data.stops.length > 0 ? "live" : "empty");
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error("Tayi live transport data could not be loaded", error);
        setNetworkState("error");
      });
    return () => { active = false; };
  }, []);

  const activeStops = network?.stops ?? [];
  const activeLegs = network?.legs ?? [];
  const activeVehicleInfo = network?.vehicleInfo ?? {};
  const activeCategories = network?.categories ?? [];
  const activePopular = activeStops.slice(0, 6).map((stop) => stop.name);
  const isLive = networkState === "live" || networkState === "empty";
  const sourceLabel =
    networkState === "loading" ? "Loading live guide" :
    networkState === "live" ? "Live guide" :
    networkState === "empty" ? "Guide being updated" : "Database unavailable";

  const origin = resolveAvailableStop(activeStops, from);
  const destination = resolveAvailableStop(activeStops, to);
  const trips = useMemo(
    () => origin && destination ? rankTrips(findTrips(origin.id, destination.id, activeLegs), style) : [],
    [origin?.id, destination?.id, style, activeLegs]
  );

  function search(event: FormEvent) {
    event.preventDefault();
    if (networkState === "loading") {
      setNotice("Tayi is loading its live transport guide. Please try again shortly.");
      return;
    }
    if (networkState === "empty") {
      setNotice("Tayi is adding its first transport connections. Please check back shortly.");
      return;
    }
    if (networkState === "error") {
      setNotice("Tayi could not connect to the live transport guide. Please refresh and try again.");
      return;
    }
    if (!origin || !destination) {
      setNotice("Choose both locations from the suggestions. You can type just a few letters, even when you are unsure of the spelling.");
      return;
    }
    if (origin.id === destination.id) {
      setNotice("Choose two different places for your journey.");
      return;
    }
    setSelected(null);
    setNotice("");
    setSearched(true);
    setTab("trip");
  }

  function swap() { setFrom(to); setTo(from); setSearched(false); setSelected(null); }

  function openReport(id: string) {
    const leg = activeLegs.find((item) => item.id === id);
    if (!leg) return;
    setReportFor(id); setVehicle(leg.vehicle); setAmount(""); setNote("");
  }

  async function submitReport(event: FormEvent) {
    event.preventDefault();
    if (!reportFor || Number(amount) <= 0) return;
    const leg = activeLegs.find((item) => item.id === reportFor);
    if (!leg) return;

    if (supabase && isLive) {
      const { error } = await supabase.from("community_reports").insert({
        report_type: "fare",
        status: "pending",
        payload: {
          leg_id: leg.id,
          from_stop_id: leg.from,
          to_stop_id: leg.to,
          vehicle_type_id: network?.vehicleIdsByName[vehicle] ?? (vehicle === leg.vehicle ? leg.vehicleTypeId ?? null : null),
          vehicle_name: vehicle,
          amount: Number(amount),
          currency: "NGN",
          note: note.trim(),
          reported_at: new Date().toISOString()
        }
      });
      if (error) {
        setNotice("Your fare report could not be submitted: " + error.message);
        return;
      }
      setReportFor(null);
      setAmount("");
      setNote("");
      setNotice("Thanks. Your report is in Tayi's review queue. An admin will check it and update the public guide where appropriate.");
      return;
    }

    setNotice("Tayi could not submit this report because the live database is unavailable. Please try again later.");
  }

  const currentReportLeg = activeLegs.find((leg) => leg.id === reportFor);

  function useMyLocation() {
    if (!navigator.geolocation) { setNotice("Location is not available in this browser. Type a nearby landmark instead."); return; }
    setNotice("Requesting location permission…");
    navigator.geolocation.getCurrentPosition(
      () => setNotice("Location permission received. Choose the nearest landmark as your starting point; automatic stop matching is not connected yet."),
      () => setNotice("Location permission was not granted. You can type a nearby landmark instead."),
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => { setTab("trip"); setSelected(null); }} aria-label="Tayi home">
        <span className="brand-mark"><Compass size={21} /></span><span>Tayi<span className="brand-dot">.</span></span>
      </button>
      <div className="topbar-right"><span className="city-label"><MapPin size={14} /> Port Harcourt</span><span className="live-label"><i /> {sourceLabel}</span></div>
    </header>

    <main className="main-content">
      {tab === "trip" && !selected && !searched && <>
        <section className="search-panel">
          <div className="search-heading"><div><span className="section-kicker">START A JOURNEY</span><h2>Where are you heading?</h2></div></div>
          <form onSubmit={search}>
            <div className="location-fields">
              <LocationAutocomplete
                id="from"
                label="FROM"
                value={from}
                stops={activeStops}
                placeholder="Enter your starting point"
                leading={<i className="location-bullet start" />}
                helper={<><Navigation size={13} /><button type="button" onClick={useMyLocation}>Use my location</button><span>or type a nearby place</span></>}
                onChange={setFrom}
                onSelect={(stop) => { setFrom(stop.name); setNotice(""); }}
              />
              <button type="button" className="swap-button" onClick={swap} aria-label="Swap starting point and destination" title="Swap locations"><ArrowUpDown size={18} /></button>
              <LocationAutocomplete
                id="to"
                label="TO"
                value={to}
                stops={activeStops}
                placeholder="Where do you want to go?"
                leading={<i className="location-bullet end" />}
                onChange={setTo}
                onSelect={(stop) => { setTo(stop.name); setNotice(""); }}
              />
            </div>
            <button className="primary-button search-button" type="submit"><Search size={18} /> Find my route <ArrowRight size={17} /></button>
          </form>
          {networkState === "loading" && <div className="inline-notice"><Info size={15} />Loading places, stops, routes and fares from Tayi's live guide…</div>}
          {networkState === "empty" && <div className="inline-notice"><Info size={15} />There are no approved transport stops or route connections in the live guide yet. Add and approve them in Admin to make journeys searchable.</div>}
          {networkState === "error" && <div className="inline-notice"><Info size={15} />The live transport database could not be reached. Refresh the page or try again later. No sample data is shown.</div>}
          {notice && <div className="inline-notice"><Info size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button></div>}
        </section>

        {activePopular.length > 0 && <section className="popular-section"><div className="section-heading"><div><span className="section-kicker">QUICK PICKS</span><h2>Popular places</h2></div><span className="muted-small">Around Port Harcourt</span></div>
          <div className="popular-grid">{activePopular.map((place, i) => <button className="popular-place" key={place} onClick={() => { setTo(place); setNotice(""); }}><span className={"popular-icon icon-" + (i % 6)}>{["🎓", "🚌", "📍", "🏙️", "🚏", "🏘️"][i]}</span><span>{place}</span><ArrowUpDown size={13} className="place-arrow" /></button>)}</div>
        </section>}

        {activeCategories.length > 0 && <section className="category-section"><div className="section-heading"><div><span className="section-kicker">EXPLORE BY TYPE</span><h2>What are you looking for?</h2></div></div>
          <div className="category-grid">{activeCategories.map((category) => <button className="category-card" key={category.label} onClick={() => { setTo(category.examples[0]); setNotice(category.examples[0] + " selected. Press Find my route to continue."); }}><span>{category.icon}</span><strong>{category.label}</strong><small>{category.examples[0]}</small></button>)}</div>
        </section>}

        <section className="hero">
          <div className="hero-copy"><div className="eyebrow"><i /> YOUR CITY, YOUR WAY</div><h1>Where you<br /><em>dey go?</em></h1><p>Find a way there with buses, keke and the everyday routes people use.</p></div>
          <div className="hero-art" aria-hidden="true"><div className="art-sun" /><div className="art-route" /><div className="art-route route-two" /><div className="art-pin"><MapPin size={24} /></div><div className="art-bus"><Bus size={40} /></div><i className="art-dot dot-one" /><i className="art-dot dot-two" /></div>
        </section>

        <section className="how-card"><span className="how-icon"><ShieldCheck size={21} /></span><div><strong>Travel with the latest guide</strong><p>{networkState === "error" ? "Live transport information is temporarily unavailable. Please try again later." : networkState === "empty" ? "We are adding more approved stops and connections. Check back as the guide expands." : "Use Tayi's live route guide to find your way. Fares and travel conditions may change; confirm details with transport operators before setting off."}</p></div><ArrowRight size={17} /></section>
        <div className="data-note live-guide-note"><Info size={17} /><span>Information in this guide is maintained live by Tayi and may change. Fares and travel conditions can vary, so please confirm before boarding.</span></div>
      </>}

      {tab === "trip" && searched && !selected && <section className="results-view">
        <button className="back-link" onClick={() => setSearched(false)}><ArrowLeft size={16} /> Back to search</button>
        <span className="section-kicker">ROUTE SEARCH</span><h1 className="result-header">{from} <span>to</span> {to}</h1>
        {!origin || !destination ? <Empty title={networkState === "empty" ? "Transport routes are being added" : "Choose a known place"} text={networkState === "empty" ? "There are currently no approved transport stops or route connections in the live database. Please check again after the Tayi admin publishes the first routes." : networkState === "error" ? "The live transport network could not be loaded. Refresh the page and try again." : "Choose a place from the suggestions."} />
          : trips.length === 0 ? <Empty title="No mapped connection yet" text="There is no approved route connecting these places yet. Check another pair of stops or ask the Tayi admin to add this connection." />
          : <><div className="style-picker"><div><SlidersHorizontal size={16} /><strong>Choose your trip style</strong></div><div className="style-options">{tripStyles.map((item) => <button key={item} className={style === item ? "active" : ""} onClick={() => setStyle(item)}>{item}</button>)}</div></div>
            <div className="routes-list">{trips.map((trip, index) => <button className="route-option" key={trip.id} onClick={() => setSelected(trip)}>
              <div className="route-option-top"><span className="route-tag">{index === 0 ? "Suggested route" : "Alternative route"}</span><span className="route-option-time"><Clock3 size={14} /> {formatMinutes(trip.minutes)}</span></div>
              <div className="route-path">{trip.legs.map((leg, i) => <span key={leg.id + i}>{activeStops.find((s) => s.id === leg.start)?.name}{i < trip.legs.length - 1 && <i> → </i>}</span>)}<i> → </i><strong>{to}</strong></div>
              <div className="route-option-bottom"><span>{trip.legs.map((leg) => leg.vehicle).join(" · ")}</span><strong>{trip.unpricedCount ? (trip.pricedFare[0] ? "Partial fare" : "Fare not published") : formatNaira(trip.pricedFare[0]) + "–" + formatNaira(trip.pricedFare[1])}</strong><ArrowRight size={16} /></div>
            </button>)}</div>
          </>}
        {notice && <div className="inline-notice"><Info size={15} />{notice}<button onClick={() => setNotice("")}><X size={14} /></button></div>}
      </section>}

      {tab === "trip" && selected && <section className="results-view">
        <button className="back-link" onClick={() => setSelected(null)}><ArrowLeft size={16} /> Back to routes</button>
        <div className="result-title-row"><div><span className="section-kicker">YOUR JOURNEY</span><h1>{from} <span>to</span><br />{to}</h1></div><span className="live-label"><i /> {sourceLabel}</span></div>
        <div className="journey-summary">
          <Summary icon={<Clock3 size={17} />} value={formatMinutes(selected.minutes)} label="Travel time" />
          <Summary icon={<Bus size={17} />} value={selected.legs.length + " rides"} label={selected.changes + " change" + (selected.changes === 1 ? "" : "s")} />
          <Summary icon={<span className="naira-symbol">₦</span>} value={selected.unpricedCount ? "Partial fare" : formatNaira(selected.pricedFare[0]) + "–" + formatNaira(selected.pricedFare[1])} label={selected.unpricedCount ? selected.unpricedCount + " price needed" : "Estimated total"} />
        </div>
        {selected.unpricedCount > 0 && <div className="fare-warning"><Info size={18} /><div><strong>Some fares are not confirmed yet</strong><p>This route is still shown. The amount above only covers priced legs, so your full journey cost is not available yet.</p></div></div>}
        <div className="timeline-heading"><div><span className="section-kicker">STEP BY STEP</span><h2>Your route</h2></div></div>
        <div className="timeline">{selected.legs.map((leg, index) => {
          const reverse = leg.direction === "reverse";
          const startName = activeStops.find((s) => s.id === leg.start)?.name ?? leg.start;
          const endName = activeStops.find((s) => s.id === leg.end)?.name ?? leg.end;
          return <article className="leg-card" key={leg.id + index}>
            <div className="leg-number">{index + 1}</div><div className="leg-main">
              <div className="leg-topline"><span className="vehicle-pill"><Bus size={14} />{leg.vehicle}</span><span className="time-pill"><Clock3 size={13} />{formatMinutes(leg.minutes)}</span></div>
              <h3>{startName} <ArrowRight size={15} /> {endName}</h3>
              <Instruction label="Board at" value={reverse ? leg.dropAt : leg.boardAt} />
              <Instruction label="Look for" value={reverse ? "Vehicles heading towards " + startName : leg.heading} />
              <Instruction label="Drop at" value={reverse ? leg.boardAt : leg.dropAt} />
              <div className="landmark-line"><MapPin size={13} />{leg.landmarks.join(" → ")}</div>
              <div className="leg-bottom"><div>{leg.fare ? <><strong className="fare-value">{formatNaira(leg.fare[0])}–{formatNaira(leg.fare[1])}</strong><small>{leg.lastConfirmed ? "Last confirmed " + formatConfirmedDate(leg.lastConfirmed) : "Guide estimate · may vary"}</small></> : <><strong className="unknown-fare">Price needed</strong><small>Help riders by reporting what you paid</small></>}</div><button className="contribute-button" onClick={() => openReport(leg.id)}><Plus size={14} /> Report fare</button></div>
            </div>
          </article>;
        })}</div>
        <div className="end-point"><span className="end-icon"><MapPin size={17} /></span><div><strong>You have arrived</strong><p>{to}</p></div></div>
        <div className="route-feedback"><strong>Did these directions help?</strong><div><button onClick={() => setNotice("Thanks for your feedback.")}>Yes, helpful</button><button onClick={() => setNotice("Thanks. We will use this feedback to improve route details.")}>Needs improvement</button></div></div>
        {notice && <div className="inline-notice"><Info size={15} />{notice}<button onClick={() => setNotice("")}><X size={14} /></button></div>}
      </section>}

      {tab === "fares" && <section className="subpage"><span className="section-kicker">LIVE FARE GUIDE</span><h1>Fare <em>check.</em></h1><p className="subpage-intro">Use the current fare guide to estimate what a journey may cost. Fares can change by time, demand and operator; confirm the amount before boarding.</p>
        <div className="data-note"><Info size={17} /><span>Guide fares are maintained in Tayi's live database and may not reflect every operator's current price. Help keep them up to date by reporting what you paid.</span></div>
        {activeLegs.length ? <div className="fare-table">{activeLegs.map((leg) => <div className="fare-row" key={leg.id}><div><strong>{activeStops.find((s) => s.id === leg.from)?.name} → {activeStops.find((s) => s.id === leg.to)?.name}</strong><small>{leg.vehicle} · {activeVehicleInfo[leg.vehicle] || "Passenger capacity not specified"}</small></div><div className="fare-row-price">{leg.fare ? <><strong>{formatNaira(leg.fare[0])}–{formatNaira(leg.fare[1])}</strong><small>{leg.lastConfirmed ? "Confirmed " + formatConfirmedDate(leg.lastConfirmed) : "Guide amount · may vary"}</small></> : <><strong className="unknown-fare">Price needed</strong><small>Not yet supplied</small></>}</div><button onClick={() => openReport(leg.id)} aria-label="Report fare"><Plus size={16} /></button></div>)}</div> : <Empty title="No published fares yet" text="Fare information will appear here as approved route connections and fares are added." />}
      </section>}

    </main>

    <footer className="bottom-nav">
      <button className={tab === "trip" ? "selected" : ""} onClick={() => { setTab("trip"); setSelected(null); setSearched(false); }}><Compass size={19} /><span>Journey</span></button>
      <button className={tab === "fares" ? "selected" : ""} onClick={() => { setTab("fares"); setSelected(null); }}><SlidersHorizontal size={19} /><span>Fare check</span></button>
    </footer>
    <footer className="desktop-footer">
      <p className="footer-motto">Tayi helps you navigate local transport. <span>People move better when local knowledge is shared.</span></p>
      <p><strong>Designed by Rollet Oso.</strong> Managed by <strong>Likwid Digital.</strong> © 2026.</p>
      <p className="footer-open-source">Tayi is open source. You are welcome to fork the code, improve it and build a better version. Please retain the project licence and acknowledge Rollet Oso as the original idea creator.</p>
      <a href="https://github.com/RolletOso/tayi" target="_blank" rel="noreferrer">View the open-source code on GitHub</a>
    </footer>

    {reportFor && currentReportLeg && <div className="modal-backdrop" onClick={() => setReportFor(null)}><div className="report-modal" onClick={(event) => event.stopPropagation()}>
      <div className="modal-head"><div><span className="section-kicker">HELP IMPROVE TAYI</span><h2>Report a fare</h2></div><button onClick={() => setReportFor(null)} aria-label="Close"><X size={19} /></button></div>
      <p className="modal-route">{activeStops.find((s) => s.id === currentReportLeg.from)?.name} → {activeStops.find((s) => s.id === currentReportLeg.to)?.name}</p>
      <form onSubmit={submitReport}><label>Vehicle type</label><select value={vehicle} onChange={(e) => setVehicle(e.target.value as VehicleType)}>{Object.keys(activeVehicleInfo).map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <label>How much did you pay? (₦)</label><input type="number" min="1" step="10" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 300" />
        <label>Extra detail (optional)</label><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Time of day, direction or anything useful…" rows={3} />
        <div className="modal-note"><Info size={15} />Your report goes to Tayi's review queue. The admin checks it and updates the public fare where appropriate.</div>
        <button className="primary-button full-button" type="submit"><Check size={17} /> Save fare report</button>
      </form>
    </div></div>}
  </div>;
}

function LocationAutocomplete({
  id,
  label,
  value,
  stops,
  placeholder,
  leading,
  helper,
  onChange,
  onSelect
}: {
  id: string;
  label: string;
  value: string;
  stops: Stop[];
  placeholder: string;
  leading: ReactNode;
  helper?: ReactNode;
  onChange: (value: string) => void;
  onSelect: (stop: Stop) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const suggestions = useMemo(() => getLocationSuggestions(stops, value), [stops, value]);
  const showDropdown = isOpen && value.trim().length >= 2;

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => Math.min(current < 0 ? 0 : current + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp" && suggestions.length) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => Math.max(current < 0 ? 0 : current - 1, 0));
    } else if (event.key === "Enter" && showDropdown && suggestions.length) {
      event.preventDefault();
      onSelect(suggestions[activeIndex >= 0 ? Math.min(activeIndex, suggestions.length - 1) : 0].stop);
      setIsOpen(false);
    } else if (event.key === "Escape") {
      setIsOpen(false);
    }
  }

  return <div className="field-stack location-autocomplete" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOpen(false);
  }}>
    <label htmlFor={id}>{label}</label>
    <div className="location-input">
      {leading}
      <input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showDropdown && suggestions.length > 0}
        aria-controls={`${id}-suggestions`}
        aria-activedescendant={showDropdown && activeIndex >= 0 && suggestions[activeIndex] ? `${id}-option-${suggestions[activeIndex].stop.id}` : undefined}
        autoComplete="off"
        value={value}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => { onChange(event.target.value); setActiveIndex(-1); setIsOpen(true); }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
      />
    </div>
    {showDropdown && <div className="location-suggestions" id={`${id}-suggestions`} role="listbox">
      {suggestions.length ? suggestions.map((suggestion, index) => (
        <button
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          id={`${id}-option-${suggestion.stop.id}`}
          className={index === activeIndex ? "location-suggestion active" : "location-suggestion"}
          key={suggestion.stop.id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => { onSelect(suggestion.stop); setIsOpen(false); }}
        >
          <span className="suggestion-pin"><MapPin size={15} /></span>
          <span className="suggestion-copy"><strong>{suggestion.stop.name}</strong><small>{suggestion.stop.area || suggestion.matchedLabel}</small></span>
          <span className="suggestion-match">{suggestion.matchedLabel !== suggestion.stop.name ? "Also known as " + suggestion.matchedLabel : "Select"}</span>
        </button>
      )) : <div className="location-no-match">No close matches yet. Try another spelling or a nearby landmark.</div>}
    </div>}
    <div className="field-subtext">{helper ?? (id === "from" ? <><Navigation size={13} /><span>Start typing, then select your location</span></> : <><MapPin size={13} /><span>Search a stop, landmark, school or market</span></>)}</div>
  </div>;
}

function Summary({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return <div>{icon}<strong>{value}</strong><small>{label}</small></div>;
}
function Instruction({ label, value }: { label: string; value: string }) {
  return <div className="instruction"><strong>{label}</strong><span>{value}</span></div>;
}
function Empty({ title, text, action }: { title: string; text: string; action?: () => void }) {
  return <div className="empty-card"><Compass size={24} /><h3>{title}</h3><p>{text}</p>{action && <button className="primary-button" onClick={action}>Plan a trip</button>}</div>;
}
