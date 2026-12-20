/**
 * WARMTH INTELLIGENCE ENGINE
 *
 * An explainable 0–100 Warmth Priority Score per shelter, built from five
 * weighted factors (weights are configurable by administrators):
 *
 *   shortage   — share of the open request still unmet (after pledges)
 *   daysLeft   — how many days of stock the shelter has, from its own consumption history
 *   weather    — how cold the coming nights are
 *   urgency    — the urgency the shelter itself reported
 *   freshness  — how old the shelter's inventory report is
 *
 * Every factor is 0..1 and comes with a plain-English reason, so the score can
 * always be explained. Stale or unverified data lowers the CONFIDENCE and asks
 * for verification; it never invents demand ("Silent Need Detection" only
 * flags a shelter for a check, it does not create requests or dispatch stock).
 *
 * Pure functions: the same code runs in the browser and in Lambda.
 */
import type { ItemKind, Settings, Shelter, ShelterNeed, ScoringWeights, Urgency } from './domain';
import { remainingOf } from './domain';

export interface WeatherDay {
  date: string;
  minC: number;
  maxC: number;
}

export interface WeatherOutlook {
  source: 'open-meteo' | 'fallback';
  fetchedAt: string;
  days: WeatherDay[];
}

export type PriorityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface Factor {
  key: keyof ScoringWeights;
  label: string;
  value: number; // 0..1
  weight: number; // as configured
  points: number; // contribution to the 0..100 score
  reason: string;
}

export interface KindOutlook {
  kind: ItemKind;
  stock: number | null; // estimated pieces on hand now
  dailyUse: number | null;
  daysLeft: number | null;
  unmet: number; // open request still uncovered
  requested: number;
  hasOpenRequest: boolean;
}

export interface SilentNeed {
  shelterId: string;
  kind: ItemKind;
  estimatedStock: number;
  weeklyUse: number;
  daysSinceVerified: number;
  reason: string;
}

export interface ShortagePrediction {
  shelterId: string;
  kind: ItemKind;
  daysLeft: number;
  runsOutOn: string;
  reason: string;
}

export interface ShelterPriority {
  shelter: Shelter;
  score: number;
  level: PriorityLevel;
  confidence: Confidence;
  confidenceNotes: string[];
  needsVerification: boolean;
  daysSinceVerified: number | null;
  factors: Factor[];
  kinds: KindOutlook[];
  unmetTotal: number;
  summary: string;
}

export interface IntelligenceReport {
  priorities: ShelterPriority[];
  silentNeeds: SilentNeed[];
  predictions: ShortagePrediction[];
  weather: WeatherSummary;
}

export interface WeatherSummary {
  source: WeatherOutlook['source'];
  coldestC: number | null;
  severity: number; // 0..1
  coldWave: boolean;
  label: string;
}

const URGENCY_VALUE: Record<Urgency, number> = { CRITICAL: 1, HIGH: 0.7, MEDIUM: 0.4, LOW: 0.15 };
const DAY = 86_400_000;

export function levelFor(score: number): PriorityLevel {
  return score >= 80 ? 'CRITICAL' : score >= 60 ? 'HIGH' : score >= 35 ? 'MEDIUM' : 'LOW';
}

/** Typical Delhi winter nights, used only when the live forecast cannot be fetched. */
export function fallbackWeather(now = new Date()): WeatherOutlook {
  const mins = [6, 5, 4, 5, 7];
  return {
    source: 'fallback',
    fetchedAt: now.toISOString(),
    days: mins.map((m, i) => ({ date: new Date(now.getTime() + i * DAY).toISOString().slice(0, 10), minC: m, maxC: m + 13 })),
  };
}

export function summarizeWeather(w: WeatherOutlook): WeatherSummary {
  const next = w.days.slice(0, 4);
  if (!next.length) return { source: w.source, coldestC: null, severity: 0, coldWave: false, label: 'No forecast' };
  const coldest = Math.min(...next.map((d) => d.minC));
  const severity = coldest <= 4 ? 1 : coldest <= 8 ? 0.75 : coldest <= 12 ? 0.45 : coldest <= 16 ? 0.2 : 0;
  const drop = next[0].minC - coldest;
  const coldWave = coldest <= 5 || drop >= 4;
  const label = coldest <= 4 ? 'Severe cold' : coldest <= 8 ? 'Very cold nights' : coldest <= 12 ? 'Cold nights' : 'Mild';
  return { source: w.source, coldestC: coldest, severity, coldWave, label };
}

function daysLeftValue(d: number | null): number {
  if (d === null) return 0.5; // unknown: neither alarming nor reassuring
  return d <= 1 ? 1 : d <= 3 ? 0.8 : d <= 7 ? 0.5 : d <= 14 ? 0.25 : 0;
}

function round(n: number, dp = 1) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Estimate today's stock: last verified count minus expected use since then. */
function estimateStock(verified: number | null | undefined, weeklyUse: number | null | undefined, daysSince: number | null): number | null {
  if (verified == null) return null;
  if (!weeklyUse || daysSince == null) return verified;
  return Math.max(0, Math.round(verified - (weeklyUse / 7) * daysSince));
}

export function scoreShelter(shelter: Shelter, needs: ShelterNeed[], weather: WeatherSummary, settings: Settings, now = new Date()): ShelterPriority {
  const w = settings.weights;
  const open = needs.filter((n) => n.shelterId === shelter.id && n.status === 'OPEN');
  const verifiedAt = shelter.inventoryVerifiedAt ? new Date(shelter.inventoryVerifiedAt).getTime() : null;
  const daysSinceVerified = verifiedAt === null ? null : Math.max(0, (now.getTime() - verifiedAt) / DAY);

  const kinds: KindOutlook[] = (['BLANKET', 'JACKET'] as ItemKind[]).map((kind) => {
    const verified = kind === 'BLANKET' ? shelter.currentBlankets : shelter.currentJackets;
    const weekly = kind === 'BLANKET' ? shelter.weeklyBlanketUse : shelter.weeklyJacketUse;
    const stock = estimateStock(verified, weekly, daysSinceVerified);
    const dailyUse = weekly ? weekly / 7 : null;
    const ofKind = open.filter((n) => n.kind === kind);
    return {
      kind,
      stock,
      dailyUse,
      daysLeft: stock !== null && dailyUse ? round(stock / dailyUse) : null,
      unmet: ofKind.reduce((t, n) => t + Math.max(0, remainingOf(n)), 0),
      requested: ofKind.reduce((t, n) => t + Math.max(0, n.requested - n.fulfilled), 0),
      hasOpenRequest: ofKind.length > 0,
    };
  });

  const requested = kinds.reduce((t, k) => t + k.requested, 0);
  const unmetTotal = kinds.reduce((t, k) => t + k.unmet, 0);
  const shortage = requested ? unmetTotal / requested : 0;
  const knownDays = kinds.map((k) => k.daysLeft).filter((d): d is number => d !== null);
  const minDays = knownDays.length ? Math.min(...knownDays) : null;
  const stillNeeded = open.filter((n) => remainingOf(n) > 0);
  const topUrgency = stillNeeded.reduce<Urgency | null>((top, n) => (!top || URGENCY_VALUE[n.urgency] > URGENCY_VALUE[top] ? n.urgency : top), null);
  const freshness = daysSinceVerified === null ? 1 : Math.min(1, daysSinceVerified / 7);

  const raw: Omit<Factor, 'points'>[] = [
    {
      key: 'shortage',
      label: 'Inventory shortage',
      value: shortage,
      weight: w.shortage,
      reason: requested ? `${unmetTotal} of ${requested} requested pieces still have no volunteer` : 'No open request',
    },
    {
      key: 'daysLeft',
      label: 'Days of stock left',
      value: daysLeftValue(minDays),
      weight: w.daysLeft,
      reason: minDays === null ? 'No consumption history yet, so days of stock are unknown' : `About ${round(minDays)} day${minDays === 1 ? '' : 's'} of ${kinds.find((k) => k.daysLeft === minDays)?.kind === 'JACKET' ? 'jackets' : 'blankets'} left at the usual rate`,
    },
    {
      key: 'weather',
      label: 'Weather severity',
      value: weather.severity,
      weight: w.weather,
      reason: weather.coldestC === null ? 'Forecast unavailable' : `${weather.label}: coldest night ${weather.coldestC}°C in the next 4 days`,
    },
    {
      key: 'urgency',
      label: 'Reported urgency',
      value: topUrgency ? URGENCY_VALUE[topUrgency] : 0,
      weight: w.urgency,
      reason: topUrgency ? `Shelter marked its request ${topUrgency.toLowerCase()}` : 'No urgent request reported',
    },
    {
      key: 'freshness',
      label: 'Report freshness',
      value: freshness,
      weight: w.freshness,
      reason: daysSinceVerified === null ? 'Inventory has never been verified' : `Inventory last verified ${round(daysSinceVerified)} days ago`,
    },
  ];
  const totalWeight = raw.reduce((t, f) => t + Math.max(0, f.weight), 0) || 1;
  const factors: Factor[] = raw.map((f) => ({ ...f, points: round((Math.max(0, f.weight) * f.value * 100) / totalWeight) }));
  const score = Math.max(0, Math.min(100, Math.round(factors.reduce((t, f) => t + f.points, 0))));

  // Confidence: how much we trust the numbers behind the score.
  const notes: string[] = [];
  let conf = 1;
  if (daysSinceVerified === null || daysSinceVerified > settings.staleDays) {
    conf -= 0.4;
    notes.push(daysSinceVerified === null ? 'Inventory never verified' : `Inventory report is ${Math.round(daysSinceVerified)} days old`);
  }
  if (!shelter.weeklyBlanketUse && !shelter.weeklyJacketUse) {
    conf -= 0.25;
    notes.push('No consumption history');
  }
  if (!shelter.peopleVerified) {
    conf -= 0.1;
    notes.push('Headcount not verified');
  }
  if (weather.source === 'fallback') {
    conf -= 0.1;
    notes.push('Using typical weather, live forecast unavailable');
  }
  const confidence: Confidence = conf >= 0.75 ? 'HIGH' : conf >= 0.45 ? 'MEDIUM' : 'LOW';
  const top = [...factors].sort((a, b) => b.points - a.points).filter((f) => f.points > 0).slice(0, 2);
  return {
    shelter,
    score,
    level: levelFor(score),
    confidence,
    confidenceNotes: notes,
    needsVerification: daysSinceVerified === null || daysSinceVerified > settings.staleDays,
    daysSinceVerified: daysSinceVerified === null ? null : round(daysSinceVerified),
    factors,
    kinds,
    unmetTotal,
    summary: top.length ? `Mostly ${top.map((f) => f.label.toLowerCase()).join(' and ')}.` : 'Nothing pressing right now.',
  };
}

export function analyze(shelters: Shelter[], needs: ShelterNeed[], weatherOutlook: WeatherOutlook, settings: Settings, now = new Date()): IntelligenceReport {
  const weather = summarizeWeather(weatherOutlook);
  const priorities = shelters.map((s) => scoreShelter(s, needs, weather, settings, now)).sort((a, b) => b.score - a.score);
  const silentNeeds: SilentNeed[] = [];
  const predictions: ShortagePrediction[] = [];

  for (const p of priorities) {
    for (const k of p.kinds) {
      const weekly = k.kind === 'BLANKET' ? p.shelter.weeklyBlanketUse : p.shelter.weeklyJacketUse;
      const noun = k.kind === 'BLANKET' ? 'blankets' : 'jackets';
      // Predicted shortage: stock runs out within a week at the usual rate.
      if (k.daysLeft !== null && k.daysLeft < 7) {
        predictions.push({
          shelterId: p.shelter.id,
          kind: k.kind,
          daysLeft: k.daysLeft,
          runsOutOn: new Date(now.getTime() + k.daysLeft * DAY).toISOString(),
          reason: `${p.shelter.name} uses about ${weekly} ${noun} a week and has an estimated ${k.stock} left.`,
        });
      }
      // Silent need: no open request, low projected stock, and either stale data or a cold spell.
      if (!k.hasOpenRequest && weekly && k.stock !== null && k.stock <= weekly && (p.needsVerification || weather.coldWave)) {
        silentNeeds.push({
          shelterId: p.shelter.id,
          kind: k.kind,
          estimatedStock: k.stock,
          weeklyUse: weekly,
          daysSinceVerified: p.daysSinceVerified ?? 0,
          reason: `${p.shelter.name} has not asked for ${noun}, but at its usual ${weekly}/week it may have only ~${k.stock} left${p.daysSinceVerified !== null ? ` (last verified ${Math.round(p.daysSinceVerified)} days ago)` : ''}${weather.coldWave ? ' and a cold spell is coming' : ''}. Ask them to verify. Nothing is dispatched automatically.`,
        });
      }
    }
  }
  predictions.sort((a, b) => a.daysLeft - b.daysLeft);
  return { priorities, silentNeeds, predictions, weather };
}

export function priorityByShelter(report: IntelligenceReport): Map<string, ShelterPriority> {
  return new Map(report.priorities.map((p) => [p.shelter.id, p]));
}
