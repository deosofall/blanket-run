import { motion } from 'framer-motion';
import { ArrowRight, Gift, HandHeart, HeartHandshake, MapPin, PackagePlus, Sparkles, Truck, Warehouse } from 'lucide-react';
import { useMemo, useState } from 'react';
import { kindLabel } from '../../shared/domain';
import { DeliveryJourney } from '../components/journey';
import { DonationBox, FoldedBlanket, HelpingHands, HeroScene, PuffyJacket, ShelterHouse, Volunteer } from '../components/illustrations';
import { AddBundleModal } from '../components/modals';
import { Button, CountUp, Floaties, Reveal, SnowDrift } from '../components/motion';
import { FulfilPill, LevelPill, ModalSlot, NeedBar, PriorityBadge } from '../components/ui';
import { pointSummaries, shelterSummaries, stats } from '../lib/derive';
import { timeAgo } from '../lib/format';
import { go } from '../lib/router';
import { useApp } from '../state/AppContext';
import { URGENCY_WEIGHT } from '../../shared/domain';

export default function Landing() {
  const { snapshot, canManageStock } = useApp();
  const s = useMemo(() => stats(snapshot), [snapshot]);
  const points = useMemo(() => pointSummaries(snapshot).sort((a, b) => b.total - a.total).slice(0, 3), [snapshot]);
  const shelters = useMemo(
    () =>
      shelterSummaries(snapshot)
        .filter((x) => x.priority)
        .sort((a, b) => URGENCY_WEIGHT[b.priority!] - URGENCY_WEIGHT[a.priority!] || b.requested - a.requested)
        .slice(0, 3),
    [snapshot],
  );
  const [donating, setDonating] = useState(false);

  return (
    <div className="-mt-[88px]">
      {/* ------------------------------------------------------------ Hero */}
      <section className="relative overflow-hidden pb-16 pt-[120px] sm:pb-24">
        <SnowDrift count={16} fall={700} />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 lg:grid-cols-[1.05fr_1fr]">
          <div className="relative z-10">
            <motion.span initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="eyebrow">
              <Sparkles className="size-3.5" /> Turning every donation into a little more warmth
            </motion.span>
            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 text-[2.6rem] font-extrabold leading-[1.04] sm:text-6xl lg:text-[4.3rem]"
            >
              A Little Warmth{' '}
              <span className="relative inline-block whitespace-nowrap text-terracotta-600">
                Goes a Long Way.
                <svg className="absolute -bottom-3 left-0 h-3.5 w-full" viewBox="0 0 300 16" preserveAspectRatio="none" fill="none" aria-hidden>
                  <motion.path d="M4 11c60-8 140-10 292-3" stroke="#D6A84B" strokeWidth="6" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.6, duration: 0.9 }} />
                </svg>
              </span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.6 }} className="mt-6 max-w-xl text-lg leading-relaxed text-earth-soft">
              Connecting winter donations, caring volunteers, and shelters that need a little extra warmth.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="mt-8 flex flex-wrap gap-4">
              <Button size="lg" variant="primary" icon={<Gift className="size-5" />} onClick={() => go('points')}>
                Explore Donations
              </Button>
              <Button size="lg" variant="secondary" icon={<HandHeart className="size-5" />} onClick={() => go('join')}>
                Become a Volunteer
              </Button>
            </motion.div>
            <motion.dl initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div className="flex items-center gap-2">
                <FoldedBlanket width={30} />
                <dt className="sr-only">Blankets ready</dt>
                <dd><strong className="font-display text-lg font-extrabold">{s.blanketsAvailable}</strong> blankets ready</dd>
              </div>
              <div className="flex items-center gap-2">
                <PuffyJacket width={24} />
                <dt className="sr-only">Jackets ready</dt>
                <dd><strong className="font-display text-lg font-extrabold">{s.jacketsAvailable}</strong> jackets ready</dd>
              </div>
            </motion.dl>
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.94, rotate: 2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className="relative">
            <HeroScene className="w-full drop-shadow-[0_30px_40px_rgb(73_56_47/0.12)]" />
          </motion.div>
        </div>
      </section>

      {/* ------------------------------------------------------------ How it works */}
      <section className="relative py-16 sm:py-24" id="how">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="eyebrow">How it works</span>
            <h2 className="mt-4 text-3xl font-extrabold sm:text-5xl">From a pile of donations to a warm night, in four steps</h2>
          </Reveal>
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { art: <DonationBox width={110} open item="BLANKET" />, title: 'Donations arrive', body: 'Collection point managers log each sealed bag: what it is, the size, how many pieces.', tint: 'bg-mustard-soft' },
              { art: <ShelterHouse width={104} />, title: 'Shelters ask', body: 'Shelters post what they need tonight and how urgent it is. Changes reach volunteers instantly.', tint: 'bg-peach-soft' },
              { art: <Volunteer width={64} />, title: 'A volunteer claims it', body: 'Pick a bundle and we suggest the best shelter. Only one person can ever hold the same bundle.', tint: 'bg-forest-soft' },
              { art: <HelpingHands width={110} />, title: 'Warmth delivered', body: 'Mark it delivered and the stock, the request and the dashboard all update together.', tint: 'bg-cream' },
            ].map((step, i) => (
              <Reveal key={step.title} delay={i * 0.08}>
                <motion.article whileHover={{ y: -8, rotate: i % 2 ? 1 : -1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }} className="card h-full p-6">
                  <div className={`grid h-36 place-items-center rounded-[1.4rem] ${step.tint}`}>{step.art}</div>
                  <div className="mt-5 font-display text-sm font-extrabold text-terracotta-600">Step {i + 1}</div>
                  <h3 className="mt-1 text-xl font-extrabold">{step.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-earth-soft">{step.body}</p>
                </motion.article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Journey */}
      <section className="py-10 sm:py-16">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="knit-bg relative overflow-hidden rounded-[2.5rem] border border-line px-6 py-10 sm:px-12">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="eyebrow">Every delivery, end to end</span>
                <h2 className="mt-3 text-3xl font-extrabold">Follow a bundle's journey</h2>
              </div>
              <Button variant="secondary" icon={<Truck className="size-4" />} wiggle="nudge" onClick={() => go('pickups')}>
                Claim a Pickup
              </Button>
            </div>
            <div className="mt-6">
              <DeliveryJourney />
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------------ Collection points preview */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eyebrow">Collection points</span>
              <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Where the warmth is waiting</h2>
            </div>
            <Button variant="secondary" iconAfter={<ArrowRight className="size-4" />} wiggle="nudge" onClick={() => go('points')}>
              Explore Collection Points
            </Button>
          </Reveal>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {points.map((p, i) => (
              <Reveal key={p.point.id} delay={i * 0.08}>
                <PointPreview summary={p} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Shelter requests preview */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eyebrow">Shelter requests</span>
              <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Who needs a little extra tonight</h2>
            </div>
            <Button variant="secondary" iconAfter={<ArrowRight className="size-4" />} wiggle="nudge" onClick={() => go('shelters')}>
              View Shelter Requests
            </Button>
          </Reveal>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {shelters.map((sh, i) => (
              <Reveal key={sh.shelter.id} delay={i * 0.08}>
                <motion.a
                  href="#/shelters"
                  whileHover={{ y: -6 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  className={`card group block h-full p-6 ${sh.priority === 'CRITICAL' ? 'border-terracotta/60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <motion.div className="grid size-16 place-items-center rounded-2xl bg-peach-soft" whileHover={{ rotate: -6 }}>
                      <ShelterHouse width={50} />
                    </motion.div>
                    <PriorityBadge urgency={sh.priority} />
                  </div>
                  <h3 className="mt-4 text-lg font-extrabold">{sh.shelter.name}</h3>
                  <p className="mt-1 flex items-center gap-1 text-sm text-earth-soft"><MapPin className="size-3.5" />{sh.shelter.address}</p>
                  <div className="mt-4 flex gap-4 text-sm">
                    <span><strong className="font-display text-lg">{sh.blanketsStill}</strong> blankets</span>
                    <span><strong className="font-display text-lg">{sh.jacketsStill}</strong> jackets</span>
                    <span className="text-earth-soft">still needed</span>
                  </div>
                  <NeedBar requested={sh.requested} fulfilled={sh.fulfilled} pledged={sh.pledged} className="mt-4" />
                  <div className="mt-3"><FulfilPill status={sh.status} /></div>
                </motion.a>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Impact */}
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-forest px-6 py-14 text-cream sm:px-14">
            <Floaties items={[{ x: '4%', y: '14%', size: 54, kind: 0, r: -12 }, { x: '88%', y: '10%', size: 40, kind: 1 }, { x: '92%', y: '64%', size: 60, kind: 2, r: 10 }, { x: '48%', y: '78%', size: 34, kind: 1 }]} />
            <Reveal className="relative max-w-xl">
              <span className="eyebrow !bg-cream/15 !text-cream">Volunteer impact</span>
              <h2 className="mt-4 text-3xl font-extrabold !text-cream sm:text-4xl">Small runs, warm nights</h2>
              <p className="mt-3 text-cream/80">Every number below is live: it moves the moment a volunteer marks a delivery.</p>
            </Reveal>
            <dl className="relative mt-10 grid grid-cols-2 gap-6 lg:grid-cols-4">
              {[
                { v: s.piecesDelivered, l: 'Pieces delivered' },
                { v: s.completedDeliveries, l: 'Deliveries completed' },
                { v: s.activeVolunteers, l: 'Volunteers on the road' },
                { v: s.sheltersSupported, l: 'Shelters supported' },
              ].map((x, i) => (
                <Reveal key={x.l} delay={i * 0.08}>
                  <div className="rounded-[1.6rem] bg-cream/10 p-5 ring-1 ring-cream/15">
                    <dt className="text-sm text-cream/75">{x.l}</dt>
                    <dd className="mt-1 font-display text-4xl font-extrabold text-mustard sm:text-5xl"><CountUp value={x.v} /></dd>
                  </div>
                </Reveal>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Closing CTA */}
      <section className="pb-16">
        <div className="mx-auto max-w-7xl px-5">
          <Reveal className="relative overflow-hidden rounded-[2.5rem] border border-line bg-peach-soft px-6 py-14 text-center sm:px-14">
            <SnowDrift count={10} fall={420} />
            <div className="relative mx-auto max-w-2xl">
              <HelpingHands width={140} className="mx-auto" />
              <h2 className="mt-6 text-3xl font-extrabold sm:text-5xl">Tonight is cold. Someone near you is waiting.</h2>
              <p className="mt-4 text-lg text-earth-soft">Bring in a bag of blankets, or take one to a shelter. Either way, you're part of it.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-4">
                <Button size="lg" variant="primary" icon={<PackagePlus className="size-5" />} onClick={() => (canManageStock ? setDonating(true) : go('points'))}>
                  Donate Supplies
                </Button>
                <Button size="lg" variant="secondary" icon={<HeartHandshake className="size-5" />} onClick={() => go('pickups')}>
                  Claim a Pickup
                </Button>
              </div>
              {!canManageStock && <p className="mt-4 text-sm text-earth-soft">Drop donations at any collection point; a manager logs them in.</p>}
            </div>
          </Reveal>
        </div>
      </section>
      <ModalSlot>{donating && <AddBundleModal onClose={() => setDonating(false)} />}</ModalSlot>
    </div>
  );
}

function PointPreview({ summary }: { summary: ReturnType<typeof pointSummaries>[number] }) {
  const [hover, setHover] = useState(false);
  const top = summary.available[0];
  return (
    <motion.a
      href="#/points"
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="card block h-full p-6 transition-colors hover:bg-ivory"
    >
      <div className="flex items-start justify-between">
        <div className="grid size-20 place-items-center rounded-2xl bg-mustard-soft">
          <DonationBox width={66} open={hover} item={top?.kind ?? 'BLANKET'} />
        </div>
        <LevelPill level={summary.level} />
      </div>
      <h3 className="mt-4 text-lg font-extrabold">{summary.point.name}</h3>
      <p className="mt-1 flex items-center gap-1 text-sm text-earth-soft"><Warehouse className="size-3.5" />{summary.point.neighborhood} · {summary.point.hours}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-peach-soft py-2"><div className="font-display text-xl font-extrabold">{summary.blankets}</div><div className="text-xs text-earth-soft">blankets</div></div>
        <div className="rounded-2xl bg-forest-soft py-2"><div className="font-display text-xl font-extrabold">{summary.jackets}</div><div className="text-xs text-earth-soft">jackets</div></div>
        <div className="rounded-2xl bg-cream py-2"><div className="font-display text-xl font-extrabold">{summary.total}</div><div className="text-xs text-earth-soft">total</div></div>
      </div>
      <p className="mt-3 text-xs text-earth-faint">{top ? `Biggest bundle: ${kindLabel(top.kind, top.fit, top.quantity)}` : 'Waiting for donations'} · updated {timeAgo(summary.lastUpdate)}</p>
    </motion.a>
  );
}
