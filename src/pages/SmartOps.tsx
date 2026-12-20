import { motion } from 'framer-motion';
import { ArrowRight, CloudSnow, FlaskConical } from 'lucide-react';
import { PassportBook, RadarDish, RescueRing, WarmthThermometer } from '../components/illustrations';
import { Button, Reveal, SnowDrift } from '../components/motion';
import { DemoDataBadge, OverviewStats, SmartOpsCards } from '../components/SmartOps';
import { SectionTitle } from '../components/ui';
import { go } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';

const LOOP = [
  { art: <RadarDish width={56} sweep={false} />, title: 'Radar spots idle stock', body: '40 blankets waiting 5 days at Dwarka' },
  { art: <WarmthThermometer width={50} />, title: 'Intelligence ranks need', body: 'Shelter B scores 82: critical shortage, 4°C nights' },
  { art: <PassportBook width={50} />, title: 'Admin approves, volunteer claims', body: 'Passport logs every step with a QR trail' },
  { art: <RescueRing width={50} />, title: 'Plans change? Rescue', body: 'Shelter B got covered; volunteer approves Shelter C' },
];

export default function SmartOps() {
  const smart = useSmartWarmth();
  const { weather } = smart.intel;
  return (
    <div className="mx-auto max-w-7xl px-5">
      <section className="relative mb-8 overflow-hidden rounded-[2.5rem] bg-forest px-6 py-10 text-cream sm:px-12">
        <SnowDrift count={12} fall={420} />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="eyebrow !bg-cream/15 !text-cream">Smart Warmth Operations</span>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight !text-cream sm:text-5xl">No blanket forgotten. No donation wasted. No shelter left unnoticed.</h1>
            <p className="mt-3 text-cream/80">Four modules that share one live picture of stock, shelters and volunteers, and keep it consistent.</p>
          </div>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex items-center gap-3 rounded-2xl bg-cream/10 px-4 py-3 ring-1 ring-cream/15">
              <CloudSnow className="size-6 text-mustard" />
              <div className="text-sm">
                <div className="font-display font-bold">{weather.label}{weather.coldestC !== null ? `, low of ${weather.coldestC}°C` : ''}</div>
                <div className="text-cream/70">{weather.source === 'open-meteo' ? 'Live forecast · Open-Meteo' : 'Typical winter nights (live forecast unavailable)'}</div>
              </div>
            </div>
            <DemoDataBadge />
          </div>
        </div>
      </section>

      <SectionTitle title="Overview" subtitle="Straight from the database, updated live" />
      <OverviewStats />

      <div className="mt-10">
        <SectionTitle title="The four modules" subtitle="Each card opens its full workspace" />
        <SmartOpsCards smart={smart} />
      </div>

      <section className="mt-12">
        <SectionTitle title="How they work together" subtitle="One loop, one source of truth: every step updates the next module" />
        <div className="knit-bg relative overflow-hidden rounded-[2.25rem] border border-line p-6 sm:p-8">
          <ol className="grid gap-4 md:grid-cols-4">
            {LOOP.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.08}>
                <li className="relative h-full rounded-[1.6rem] bg-white p-5 shadow-[var(--shadow-soft)]">
                  <div className="flex items-center gap-3">
                    <span className="grid size-8 place-items-center rounded-full bg-terracotta-600 font-display text-sm font-extrabold text-cream">{i + 1}</span>
                    <motion.span whileHover={{ rotate: -8 }}>{s.art}</motion.span>
                  </div>
                  <h3 className="mt-3 font-extrabold">{s.title}</h3>
                  <p className="mt-1 text-sm text-earth-soft">{s.body}</p>
                  {i < LOOP.length - 1 && <ArrowRight className="absolute -right-4 top-1/2 hidden size-5 -translate-y-1/2 text-terracotta md:block" />}
                </li>
              </Reveal>
            ))}
          </ol>
          <p className="mt-5 text-sm text-earth-soft">
            After delivery the passport closes the story, the radar drops the bundle from idle stock, and the shelter's new stock lowers its priority score. All in the same transactions that move the stock.
          </p>
          <Button className="mt-4" variant="secondary" icon={<FlaskConical className="size-4" />} onClick={() => go('lab')}>
            Watch the whole loop run live
          </Button>
        </div>
      </section>
    </div>
  );
}
