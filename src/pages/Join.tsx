import { motion } from 'framer-motion';
import { ArrowRight, HandHeart, LogIn } from 'lucide-react';
import { useState } from 'react';
import { roleOf } from '../../shared/domain';
import { Volunteer } from '../components/illustrations';
import { Button, SnowDrift } from '../components/motion';
import { ROLE_LABEL } from '../components/Nav';
import { Avatar, Field } from '../components/ui';
import { go } from '../lib/router';
import { DEMO_PERSONAS, registerVolunteer } from '../personas';
import { useApp } from '../state/AppContext';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+\d][\d\s-]{7,15}$/;

/**
 * Volunteer registration + account picker.
 * Demo Mode: registered volunteers are kept in this browser.
 * Cloud mode: sign-up happens in the Cognito screen before the app loads, so this page just confirms who you are.
 */
export default function Join() {
  const { actor, switchPersona, celebrate, api } = useApp();
  const [form, setForm] = useState({ name: '', email: '', phone: '', area: '', agree: false });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const blur = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const errors = {
    name: form.name.trim().length < 2 ? 'Tell us what to call you (2 letters or more).' : form.name.length > 40 ? 'Keep it under 40 characters.' : null,
    email: !EMAIL.test(form.email.trim()) ? 'Enter an email like you@example.com.' : null,
    phone: !PHONE.test(form.phone.trim()) ? 'Enter a phone number shelters can reach you on.' : null,
    area: form.area.trim().length < 2 ? 'Which neighbourhood are you usually in?' : null,
    agree: !form.agree ? 'Please confirm you can carry a bundle (about 8–10 kg).' : null,
  };
  const show = (k: keyof typeof errors) => (touched[k] ? errors[k] : null);
  const invalid = Object.values(errors).some(Boolean);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, phone: true, area: true, agree: true });
    if (invalid || !switchPersona) return;
    const v = registerVolunteer({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), area: form.area.trim() });
    switchPersona(v);
    celebrate({ title: `Welcome, ${v.name}!`, message: "You're signed in as a volunteer. Pick your first pickup whenever you're ready." });
    go('pickups');
  };

  if (api.mode === 'cloud') {
    return (
      <div className="mx-auto max-w-xl px-5">
        <div className="card p-8 text-center">
          <Volunteer width={90} className="mx-auto" />
          <h1 className="mt-4 text-3xl font-extrabold">You're signed in, {actor.name}</h1>
          <p className="mt-2 text-earth-soft">Your account is a {ROLE_LABEL[roleOf(actor)].toLowerCase()}. Administrators can add you to the managers or coordinators group in Cognito.</p>
          <Button className="mt-6" variant="primary" iconAfter={<ArrowRight className="size-4" />} onClick={() => go('pickups')}>See pickups</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-5 lg:grid-cols-[1.1fr_1fr]">
      <section className="card relative overflow-hidden p-6 sm:p-10">
        <span className="eyebrow">Become a volunteer</span>
        <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">Join tonight's run</h1>
        <p className="mt-2 text-earth-soft">A few details so collection points and shelters know who's coming.</p>
        <form className="mt-8 grid gap-5 sm:grid-cols-2" onSubmit={submit} noValidate>
          <Field label="Your name" error={show('name')} className="sm:col-span-2">
            {(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={(e) => set('name', e.target.value)} onBlur={() => blur('name')} placeholder="e.g. Kavya" />}
          </Field>
          <Field label="Email" error={show('email')}>
            {(p) => <input {...p} className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => set('email', e.target.value)} onBlur={() => blur('email')} placeholder="you@example.com" />}
          </Field>
          <Field label="Phone" error={show('phone')}>
            {(p) => <input {...p} className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} onBlur={() => blur('phone')} placeholder="+91 98xxx xxxxx" />}
          </Field>
          <Field label="Neighbourhood" error={show('area')} hint="We'll suggest pickups near you" className="sm:col-span-2">
            {(p) => <input {...p} className="input" value={form.area} onChange={(e) => set('area', e.target.value)} onBlur={() => blur('area')} placeholder="e.g. Lajpat Nagar" />}
          </Field>
          <div className="sm:col-span-2">
            <label className="flex items-start gap-3 text-sm font-medium">
              <input type="checkbox" className="mt-0.5 size-5 accent-terracotta-600" checked={form.agree} onChange={(e) => { set('agree', e.target.checked); blur('agree'); }} aria-invalid={!!show('agree')} />
              I can carry a bundle (about 8–10 kg) and I'll return any pickup I can't finish.
            </label>
            {show('agree') && <p className="mt-1.5 text-[13px] font-medium text-terracotta-700" role="alert">{errors.agree}</p>}
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="lg" variant="primary" icon={<HandHeart className="size-5" />} className="w-full sm:w-auto">Become a Volunteer</Button>
            <p className="mt-3 text-xs text-earth-faint">Demo Mode keeps your details in this browser only. On AWS, sign-up goes through Amazon Cognito.</p>
          </div>
        </form>
      </section>

      <section className="relative overflow-hidden rounded-[1.75rem] border border-line bg-forest p-6 text-cream sm:p-10">
        <SnowDrift count={10} fall={700} />
        <div className="relative">
          <h2 className="text-2xl font-extrabold !text-cream">Or sign in to a demo account</h2>
          <p className="mt-1 text-sm text-cream/75">One of each role, so you can see everything.</p>
          <ul className="mt-6 grid gap-3">
            {DEMO_PERSONAS.map((p, i) => (
              <motion.li key={p.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                <motion.button
                  whileHover={{ x: 6 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    switchPersona?.(p);
                    go('dashboard');
                  }}
                  className={`flex w-full items-center gap-4 rounded-[1.4rem] p-4 text-left transition-colors ${p.id === actor.id ? 'bg-cream text-earth' : 'bg-cream/10 hover:bg-cream/20'}`}
                >
                  <Avatar name={p.name} size={44} />
                  <span className="flex-1">
                    <span className="block font-display font-bold">{p.name} · {ROLE_LABEL[roleOf(p)]}</span>
                    <span className={`block text-sm ${p.id === actor.id ? 'text-earth-soft' : 'text-cream/70'}`}>{p.blurb}</span>
                  </span>
                  <LogIn className="size-5 shrink-0" />
                </motion.button>
              </motion.li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
