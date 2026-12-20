/**
 * One place where the browser runs the Smart Warmth engines on live data:
 *   - Warmth Intelligence (scores, silent needs, shortage predictions) with a live weather forecast
 *   - Warmth Recovery Radar (idle stock and matches), ranked by those same scores
 *   - Donation Rescue (claims that need attention, handovers, rescued deliveries)
 * Every page reads from this hook, so the four modules always agree with each other.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Claim, Snapshot } from '../../shared/domain';
import { isActiveClaim } from '../../shared/domain';
import { analyze, fallbackWeather, priorityByShelter, type WeatherOutlook } from '../../shared/intelligence';
import { scanRadar } from '../../shared/radar';
import { useApp } from '../state/AppContext';

const WEATHER_KEY = 'blanketrun:weather';
const WEATHER_TTL = 30 * 60_000;

/** Open-Meteo (free, no API key). Only the city's centre coordinates are sent. */
async function fetchForecast(lat: number, lng: number): Promise<WeatherOutlook> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&daily=temperature_2m_min,temperature_2m_max&timezone=auto&forecast_days=5`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`forecast ${res.status}`);
  const j = (await res.json()) as { daily: { time: string[]; temperature_2m_min: number[]; temperature_2m_max: number[] } };
  return {
    source: 'open-meteo',
    fetchedAt: new Date().toISOString(),
    days: j.daily.time.map((date, i) => ({ date, minC: Math.round(j.daily.temperature_2m_min[i]), maxC: Math.round(j.daily.temperature_2m_max[i]) })),
  };
}

export function useWeather(snapshot: Snapshot): WeatherOutlook {
  const [w, setW] = useState<WeatherOutlook>(() => {
    try {
      const cached = JSON.parse(localStorage.getItem(WEATHER_KEY) ?? 'null') as WeatherOutlook | null;
      if (cached) return cached;
    } catch {
      /* ignore */
    }
    return fallbackWeather();
  });
  const places = [...snapshot.collectionPoints, ...snapshot.shelters];
  const lat = places.length ? places.reduce((t, p) => t + p.lat, 0) / places.length : null;
  const lng = places.length ? places.reduce((t, p) => t + p.lng, 0) / places.length : null;
  useEffect(() => {
    if (lat === null || lng === null) return;
    if (w.source === 'open-meteo' && Date.now() - new Date(w.fetchedAt).getTime() < WEATHER_TTL) return;
    let cancelled = false;
    fetchForecast(lat, lng)
      .then((fresh) => {
        if (cancelled) return;
        localStorage.setItem(WEATHER_KEY, JSON.stringify(fresh));
        setW(fresh);
      })
      .catch(() => !cancelled && setW((cur) => (cur.source === 'open-meteo' ? cur : fallbackWeather())));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat !== null, lng !== null]);
  return w;
}

export interface RescueState {
  attention: Claim[]; // active claims with an alert (need changed / reroute proposed)
  proposals: Claim[]; // waiting for the volunteer's approval
  handovers: Claim[]; // requested or accepted
  active: Claim[];
  rescued: Claim[]; // delivered after a reroute or a handover
  rescuedUnits: number;
}

export function rescueState(claims: Claim[]): RescueState {
  const active = claims.filter(isActiveClaim);
  const rescued = claims.filter((c) => c.status === 'DELIVERED' && ((c.rerouteCount ?? 0) > 0 || (c.handoverCount ?? 0) > 0));
  return {
    active,
    attention: active.filter((c) => !!c.alert),
    proposals: active.filter((c) => c.alert === 'REROUTE_PROPOSED' || ((c.alert === 'NEED_REDUCED' || c.alert === 'NEED_CANCELLED') && !!c.suggestedNeedId)),
    handovers: active.filter((c) => !!c.handoverStatus),
    rescued,
    rescuedUnits: rescued.reduce((t, c) => t + (c.deliveredQuantity ?? c.quantity), 0),
  };
}

export function useSmartWarmth() {
  const { snapshot } = useApp();
  const weather = useWeather(snapshot);
  return useMemo(() => {
    const intel = analyze(snapshot.shelters, snapshot.needs, weather, snapshot.settings);
    const scoreOf = priorityByShelter(intel);
    const radar = scanRadar(
      { bundles: snapshot.bundles, points: snapshot.collectionPoints, shelters: snapshot.shelters, needs: snapshot.needs, settings: snapshot.settings },
      (id) => scoreOf.get(id)?.score ?? 0,
    );
    const rescue = rescueState(snapshot.claims);
    const statuses = { storage: 0, assigned: 0, transit: 0, delivered: 0, unsuitable: 0 };
    for (const b of snapshot.bundles) {
      if (b.status === 'AVAILABLE') {
        if (b.condition === 'DAMAGED' || b.condition === 'NEEDS_CLEANING') statuses.unsuitable++;
        else statuses.storage++;
      } else if (b.status === 'CLAIMED') statuses.assigned++;
      else if (b.status === 'IN_TRANSIT') statuses.transit++;
      else if (b.status === 'DELIVERED') statuses.delivered++;
    }
    return { weather, intel, scoreOf, radar, rescue, passports: { total: snapshot.bundles.length, ...statuses } };
  }, [snapshot, weather]);
}

export type SmartWarmth = ReturnType<typeof useSmartWarmth>;
