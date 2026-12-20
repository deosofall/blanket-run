import { motion } from 'framer-motion';
import { Cloud, Database, FlaskConical, HandHeart, Lock, ShieldCheck, Users, Warehouse, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { HelpingHands, PuffyJacket, FoldedBlanket, ShelterHouse, Volunteer } from '../components/illustrations';
import { Button, Floaties, Reveal } from '../components/motion';
import { go } from '../lib/router';
import { useApp } from '../state/AppContext';

export default function About() {
  const { api } = useApp();
  return (
    <div className="mx-auto max-w-6xl px-5">
      {/* Mission */}
      <section className="relative overflow-hidden rounded-[2.5rem] border border-line bg-cream px-6 py-14 sm:px-14">
        <Floaties items={[{ x: '84%', y: '12%', size: 46, kind: 0, r: 8 }, { x: '72%', y: '64%', size: 34, kind: 1 }, { x: '92%', y: '48%', size: 54, kind: 3, r: -10 }]} />
        <div className="relative max-w-2xl">
          <span className="eyebrow">About Blanket Run</span>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight sm:text-5xl">Warmth, delivered by neighbours, counted honestly.</h1>
          <p className="mt-5 text-lg leading-relaxed text-earth-soft">
            Every winter, people donate piles of blankets and jackets, and every winter some of it sits in a hall while a shelter across town runs out. Blanket Run
            helps a volunteer group see what each collection point has, what nearby shelters have asked for, and who is carrying what, so every bundle ends up
            somewhere it's needed.
          </p>
        </div>
      </section>

      {/* Roles */}
      <section className="mt-16">
        <Reveal>
          <h2 className="text-3xl font-extrabold">Three roles, one picture</h2>
          <p className="mt-2 text-earth-soft">Everyone sees the same live stock. What you can change depends on your role.</p>
        </Reveal>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <Role art={<Volunteer width={64} />} tint="bg-forest-soft" title="Volunteer" points={['Claims pickups and delivers them', 'Gets rerouted if a shelter changes its request mid-route', 'Can only update their own pickups']} />
          <Role art={<FoldedBlanket width={100} />} tint="bg-mustard-soft" title="Collection Point Manager" points={['Logs donated bundles into inventory', 'Keeps counts honest at the drop-off point', 'Everything a volunteer can do']} />
          <Role art={<ShelterHouse width={92} />} tint="bg-peach-soft" title="Administrator" points={["Posts and updates shelters' requests", 'Can step in on any pickup', 'Everything a manager can do']} />
        </div>
      </section>

      {/* Hard problem */}
      <section className="mt-16 grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <Reveal>
          <HelpingHands width={220} className="mx-auto" />
        </Reveal>
        <Reveal delay={0.1}>
          <span className="eyebrow">The hard part</span>
          <h2 className="mt-3 text-3xl font-extrabold">Two volunteers, one bundle, the same second</h2>
          <p className="mt-3 leading-relaxed text-earth-soft">
            When two people tap "Claim" on the same bundle, exactly one of them gets it. The other is told kindly who got there first. When a shelter's needs drop
            while someone is already driving, that volunteer is alerted straight away with a better place to take it. The counts on every screen never drift.
          </p>
          <ul className="mt-5 grid gap-3 text-[15px]">
            <Point icon={<ShieldCheck />}>Each claim is one all-or-nothing database transaction: the bundle, the shelter request and the claim change together or not at all.</Point>
            <Point icon={<Lock />}>A request id per tap makes double-taps and retries on bad networks harmless.</Point>
            <Point icon={<Zap />}>Every change is pushed live to every open screen.</Point>
          </ul>
          <Button className="mt-6" variant="primary" icon={<FlaskConical className="size-4" />} onClick={() => go('lab')}>Try it in the safety lab</Button>
        </Reveal>
      </section>

      {/* Built on AWS */}
      <section className="mt-16 rounded-[2.5rem] bg-forest px-6 py-12 text-cream sm:px-12">
        <Reveal>
          <span className="eyebrow !bg-cream/15 !text-cream">Built on AWS</span>
          <h2 className="mt-3 text-3xl font-extrabold !text-cream">Serverless from the first click</h2>
          <p className="mt-2 max-w-2xl text-cream/80">
            {api.mode === 'cloud' ? 'You are connected to the live AWS backend.' : 'You are in Demo Mode: the very same rules code runs in your browser. Deploy with Amplify to run it on AWS.'}
          </p>
        </Reveal>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: <Users />, t: 'Amazon Cognito', d: 'Sign-up, sign-in and the three roles as user groups.' },
            { icon: <Cloud />, t: 'AWS AppSync', d: 'One GraphQL API, plus a live subscription that refreshes every screen.' },
            { icon: <Zap />, t: 'AWS Lambda', d: 'The stock rules, and a sweeper every 5 minutes that returns forgotten holds.' },
            { icon: <Database />, t: 'Amazon DynamoDB', d: 'Conditional transactions so a bundle can never be claimed twice.' },
          ].map((x, i) => (
            <Reveal key={x.t} delay={i * 0.06}>
              <motion.div whileHover={{ y: -5 }} className="h-full rounded-[1.6rem] bg-cream/10 p-5 ring-1 ring-cream/15">
                <span className="grid size-11 place-items-center rounded-2xl bg-mustard text-earth [&>svg]:size-5">{x.icon}</span>
                <h3 className="mt-4 font-extrabold !text-cream">{x.t}</h3>
                <p className="mt-1 text-sm text-cream/75">{x.d}</p>
              </motion.div>
            </Reveal>
          ))}
        </div>
        <p className="mt-6 text-sm text-cream/70">Hosted with AWS Amplify Hosting. Built for WeMakeDevs Winter Hacks 2026.</p>
      </section>

      <section className="mt-16 flex flex-col items-center rounded-[2.5rem] border border-line bg-peach-soft px-6 py-12 text-center">
        <div className="flex items-end gap-2">
          <FoldedBlanket width={70} />
          <PuffyJacket width={56} />
        </div>
        <h2 className="mt-5 text-3xl font-extrabold">Got a free evening?</h2>
        <p className="mt-2 max-w-lg text-earth-soft">One run takes about an hour. It might be the reason someone sleeps warm tonight.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" icon={<HandHeart className="size-4" />} onClick={() => go('join')}>Become a Volunteer</Button>
          <Button variant="secondary" icon={<Warehouse className="size-4" />} onClick={() => go('points')}>Explore Collection Points</Button>
        </div>
      </section>
    </div>
  );
}

function Role({ art, tint, title, points }: { art: ReactNode; tint: string; title: string; points: string[] }) {
  return (
    <Reveal>
      <motion.article whileHover={{ y: -6, rotate: -0.5 }} className="card h-full p-6">
        <div className={`grid h-32 place-items-center rounded-[1.4rem] ${tint}`}>{art}</div>
        <h3 className="mt-5 text-xl font-extrabold">{title}</h3>
        <ul className="mt-3 grid gap-2 text-sm text-earth-soft">
          {points.map((p) => (
            <li key={p} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-terracotta" />{p}</li>
          ))}
        </ul>
      </motion.article>
    </Reveal>
  );
}

function Point({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-peach-soft text-terracotta-700 [&>svg]:size-4.5">{icon}</span>
      <span className="pt-1.5 text-earth">{children}</span>
    </li>
  );
}
