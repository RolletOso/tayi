import { legs } from "./data";
import type { Leg, RouteLeg, Trip } from "./types";

function neighbours(stopId: string, networkLegs: Leg[] = legs): RouteLeg[] {
  const out: RouteLeg[] = [];
  for (const leg of networkLegs) {
    if (leg.from === stopId) out.push({ ...leg, direction: "forward", start: leg.from, end: leg.to });
    if (leg.to === stopId) out.push({ ...leg, direction: "reverse", start: leg.to, end: leg.from });
  }
  return out;
}

export function findTrips(from: string, to: string, networkLegs: Leg[] = legs): Trip[] {
  if (from === to) return [];
  const queue: { at: string; route: RouteLeg[]; visited: Set<string> }[] = [
    { at: from, route: [], visited: new Set([from]) }
  ];
  const found: RouteLeg[][] = [];
  while (queue.length && found.length < 12) {
    const current = queue.shift()!;
    if (current.route.length >= 5) continue;
    for (const next of neighbours(current.at, networkLegs)) {
      if (current.visited.has(next.end)) continue;
      const route = [...current.route, next];
      if (next.end === to) found.push(route);
      else {
        const visited = new Set(current.visited);
        visited.add(next.end);
        queue.push({ at: next.end, route, visited });
      }
    }
  }

  return found.map((route, index) => {
    const min = route.every((leg) => leg.minutes[0] != null)
      ? route.reduce((total, leg) => total + Number(leg.minutes[0]), 0) : null;
    const max = route.every((leg) => leg.minutes[1] != null)
      ? route.reduce((total, leg) => total + Number(leg.minutes[1]), 0) : null;
    const priced = route.filter((leg) => leg.fare);
    return {
      id: route.map((leg) => leg.id + (leg.direction === "reverse" ? "r" : "f")).join("-") + index,
      from,
      to,
      legs: route,
      minutes: [min, max] as [number | null, number | null],
      pricedFare: [
        priced.reduce((total, leg) => total + (leg.fare?.[0] ?? 0), 0),
        priced.reduce((total, leg) => total + (leg.fare?.[1] ?? 0), 0)
      ] as [number, number],
      unpricedCount: route.filter((leg) => !leg.fare).length,
      changes: Math.max(0, route.length - 1)
    };
  });
}

export function rankTrips(trips: Trip[], style: string): Trip[] {
  const compareKnown = (a: number | null, b: number | null) =>
    a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b;
  return [...trips].sort((a, b) => {
    if (style === "Cheapest") {
      const fareA = a.unpricedCount ? Number.POSITIVE_INFINITY : (a.pricedFare[0] + a.pricedFare[1]) / 2;
      const fareB = b.unpricedCount ? Number.POSITIVE_INFINITY : (b.pricedFare[0] + b.pricedFare[1]) / 2;
      return fareA - fareB || a.unpricedCount - b.unpricedCount || compareKnown(a.minutes[0], b.minutes[0]) || a.changes - b.changes;
    }
    if (style === "Fastest") return compareKnown(a.minutes[0], b.minutes[0]) || a.changes - b.changes;
    if (style === "Fewest changes" || style === "Easiest for visitors" || style === "Better at night") {
      return a.changes - b.changes || compareKnown(a.minutes[0], b.minutes[0]);
    }
    return 0;
  });
}
