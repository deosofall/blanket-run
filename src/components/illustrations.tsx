/**
 * Hand-built SVG illustrations for the "Warmth in Motion" identity.
 * Soft outlines, rounded shapes, warm muted fills, slightly exaggerated proportions.
 * Every component renders an <svg>, so they can be nested inside a bigger scene
 * by passing x / y / width / height.
 */
import { motion } from 'framer-motion';
import type { SVGProps } from 'react';

const INK = '#49382F';
const C = {
  terracotta: '#D97745',
  cream: '#F8F1E7',
  forest: '#315B4C',
  peach: '#F2C6A8',
  mustard: '#D6A84B',
  white: '#FFFFFF',
  card: '#D9AE72',
  cardDark: '#C0925A',
};

type P = SVGProps<SVGSVGElement> & { size?: number };

function frame(vb: string, { size, ...rest }: P, ratio = 1) {
  return {
    viewBox: vb,
    width: rest.width ?? size,
    height: rest.height ?? (size ? size * ratio : undefined),
    fill: 'none',
    stroke: INK,
    strokeWidth: 2.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...rest,
  };
}

export function FoldedBlanket(props: P) {
  return (
    <svg {...frame('0 0 120 92', props, 92 / 120)}>
      <rect x="8" y="54" width="104" height="30" rx="15" fill={C.terracotta} />
      <path d="M22 69h76" stroke={C.cream} strokeDasharray="4 5" />
      <rect x="14" y="31" width="92" height="27" rx="13.5" fill={C.peach} />
      <path d="M40 31v27M62 31v27M84 31v27" stroke={C.terracotta} strokeOpacity=".45" strokeWidth="4" />
      <rect x="14" y="31" width="92" height="27" rx="13.5" />
      <rect x="20" y="8" width="80" height="27" rx="13.5" fill={C.mustard} />
      <path d="M32 21.5h56" stroke={C.cream} strokeDasharray="4 5" />
      <path d="M100 14l7-2M100 21l8 0M100 28l7 2" />
    </svg>
  );
}

export function PuffyJacket({ color = C.forest, ...props }: P & { color?: string }) {
  return (
    <svg {...frame('0 0 120 124', props, 124 / 120)}>
      <path d="M33 40C19 46 12 70 14 98c1 6 13 7 15 1 2-16 3-30 9-40z" fill={color} />
      <path d="M87 40c14 6 21 30 19 58-1 6-13 7-15 1-2-16-3-30-9-40z" fill={color} />
      <rect x="30" y="34" width="60" height="78" rx="20" fill={color} />
      <path d="M33 58c18 6 36 6 54 0M32 78c19 6 37 6 56 0M34 97c17 5 35 5 52 0" strokeOpacity=".45" />
      <path d="M44 36c2-14 30-14 32 0" fill={C.mustard} />
      <path d="M60 40v68" stroke={C.mustard} strokeWidth="3" />
      <circle cx="60" cy="52" r="2.6" fill={C.cream} stroke="none" />
    </svg>
  );
}

export function Scarf(props: P) {
  return (
    <svg {...frame('0 0 110 110', props)}>
      <path d="M18 30c18-14 56-14 74 0l-6 14c-16-10-46-10-62 0z" fill={C.terracotta} />
      <path d="M66 42l10 48-20 4-6-48z" fill={C.terracotta} />
      <path d="M58 56l14-3M60 68l14-3M62 80l14-3" stroke={C.cream} strokeWidth="4" />
      <path d="M58 94l-2 9M64 93l-1 9M70 92l0 9" />
      <path d="M30 28l2 14M48 24l1 14M66 25l-1 14" stroke={C.cream} strokeWidth="4" />
    </svg>
  );
}

export function Mitten({ color = C.mustard, ...props }: P & { color?: string }) {
  return (
    <svg {...frame('0 0 80 104', props, 104 / 80)}>
      <path d="M20 72 17 38C15 20 28 10 41 12s19 14 18 30l1 8c5-8 16-6 16 4 0 9-9 17-16 21l-2 1z" fill={color} />
      <rect x="15" y="70" width="46" height="22" rx="8" fill={C.cream} />
      <path d="M25 74v14M33 74v14M41 74v14M49 74v14" strokeOpacity=".5" strokeWidth="2" />
      <path d="M30 40c4 3 8 3 12 0" stroke={C.cream} strokeWidth="3" />
    </svg>
  );
}

export function WoollySock(props: P) {
  return (
    <svg {...frame('0 0 96 104', props, 104 / 96)}>
      <path d="M28 8h30v50c0 5 3 8 9 10l12 4c11 4 11 22-2 24l-38-2c-13-1-16-15-11-24z" fill={C.forest} />
      <path d="M28 18h30M28 28h30" stroke={C.cream} strokeWidth="4" />
      <path d="M66 68c-4 8-2 17 6 26" stroke={C.peach} strokeWidth="6" strokeOpacity=".9" />
      <rect x="26" y="4" width="34" height="9" rx="4.5" fill={C.cream} />
    </svg>
  );
}

export function Snowflake(props: P) {
  return (
    <svg {...frame('0 0 40 40', props)} stroke={props.stroke ?? INK} strokeWidth={props.strokeWidth ?? 2.2}>
      <path d="M20 4v32M6 12l28 16M6 28l28-16" />
      <path d="M16 6l4 4 4-4M16 34l4-4 4 4M5 17l5-1-1-5M35 23l-5 1 1 5M5 23l5 1-1 5M35 17l-5-1 1-5" />
    </svg>
  );
}

export function Cloud(props: P) {
  return (
    <svg {...frame('0 0 120 64', props, 64 / 120)}>
      <path d="M26 56c-12 0-20-8-18-18 2-9 11-13 19-11 2-12 14-20 27-17 8 2 14 7 16 14 5-5 14-6 20-1 6 4 7 11 5 16 9 1 15 8 13 15-1 5-6 8-12 8z" fill={C.white} />
    </svg>
  );
}

export function Heart(props: P) {
  return (
    <svg {...frame('0 0 40 36', props, 36 / 40)}>
      <path d="M20 33S4 23 4 12C4 6 9 3 13 3c3 0 6 2 7 5 1-3 4-5 7-5 4 0 9 3 9 9 0 11-16 21-16 21z" fill={C.terracotta} />
    </svg>
  );
}

/** A cardboard donation box. `open` tilts the lid and lets a folded blanket peek out. */
export function DonationBox({ open = false, item = 'BLANKET', ...props }: P & { open?: boolean; item?: 'BLANKET' | 'JACKET' }) {
  const spring = { type: 'spring' as const, stiffness: 260, damping: 16 };
  return (
    <svg {...frame('0 0 140 124', props, 124 / 140)}>
      {/* contents */}
      <motion.g initial={false} animate={{ y: open ? -9 : 2 }} transition={spring}>
        {item === 'BLANKET' ? (
          <>
            <rect x="34" y="36" width="72" height="22" rx="11" fill={C.terracotta} />
            <path d="M46 47h48" stroke={C.cream} strokeDasharray="4 4" />
          </>
        ) : (
          <>
            <rect x="44" y="30" width="52" height="32" rx="12" fill={C.forest} />
            <path d="M70 32v28" stroke={C.mustard} strokeWidth="3" />
            <path d="M48 44c14 4 30 4 44 0" strokeOpacity=".45" />
          </>
        )}
      </motion.g>
      {/* box body */}
      <path d="M18 56h104v52a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8z" fill={C.card} />
      <path d="M62 56h16v60H62z" fill={C.cream} strokeWidth="2" />
      <path d="M36 88c0-5 6-8 9-3 3-5 9-2 9 3 0 6-9 11-9 11s-9-5-9-11z" fill={C.terracotta} strokeWidth="2" />
      <path d="M90 84h18M90 92h12" strokeOpacity=".5" strokeWidth="2" />
      {/* lid flaps */}
      <motion.path
        d="M14 56h56l-4-14H18z"
        fill={C.cardDark}
        style={{ transformOrigin: '14px 56px', transformBox: 'view-box' }}
        initial={false}
        animate={{ rotate: open ? -24 : 0 }}
        transition={spring}
      />
      <motion.path
        d="M126 56H70l4-14h48z"
        fill={C.cardDark}
        style={{ transformOrigin: '126px 56px', transformBox: 'view-box' }}
        initial={false}
        animate={{ rotate: open ? 24 : 0 }}
        transition={spring}
      />
    </svg>
  );
}

/** A little delivery van. `moving` spins the wheels. */
export function DeliveryVan({ moving = false, ...props }: P & { moving?: boolean }) {
  const wheel = (cx: number) => (
    <g>
      <circle cx={cx} cy="82" r="11" fill={INK} />
      <motion.g
        style={{ transformOrigin: `${cx}px 82px`, transformBox: 'view-box' }}
        animate={moving ? { rotate: 360 } : { rotate: 0 }}
        transition={moving ? { repeat: Infinity, ease: 'linear', duration: 0.8 } : { duration: 0 }}
      >
        <circle cx={cx} cy="82" r="4.5" fill={C.cream} stroke="none" />
        <path d={`M${cx} 75v3M${cx} 86v3`} stroke={C.cream} strokeWidth="2" />
      </motion.g>
    </g>
  );
  return (
    <svg {...frame('0 0 164 100', props, 100 / 164)}>
      <path d="M10 30c0-8 6-14 14-14h70c6 0 10 4 10 10v52H18c-4 0-8-4-8-8z" fill={C.terracotta} />
      <path d="M104 36h22c6 0 10 3 13 8l12 16c2 3 3 6 3 9v4c0 4-3 7-7 7h-43z" fill={C.cream} />
      <path d="M110 42h15c3 0 5 1 7 4l8 11h-30z" fill="#BFD6CC" strokeWidth="2" />
      <circle cx="150" cy="68" r="3" fill={C.mustard} strokeWidth="1.5" />
      <path d="M48 40c0-6 7-9 11-3 4-6 11-3 11 3 0 8-11 14-11 14s-11-6-11-14z" fill={C.cream} strokeWidth="2" />
      <path d="M22 66h72" stroke={C.cream} strokeOpacity=".7" strokeDasharray="5 6" />
      {wheel(40)}
      {wheel(126)}
    </svg>
  );
}

/** A shelter: snowy roof, warm window, smoking chimney. */
export function ShelterHouse({ glow = true, ...props }: P & { glow?: boolean }) {
  return (
    <svg {...frame('0 0 150 140', props, 140 / 150)}>
      <circle className="smoke" cx="106" cy="18" r="6" fill={C.white} stroke="none" opacity=".8" />
      <circle className="smoke" style={{ animationDelay: '1.4s' }} cx="110" cy="12" r="5" fill={C.white} stroke="none" opacity=".8" />
      <rect x="96" y="24" width="16" height="26" rx="3" fill={C.terracotta} />
      <path d="M22 70V122a6 6 0 0 0 6 6h94a6 6 0 0 0 6-6V70" fill={C.cream} />
      <path d="M10 74 75 24l65 50c3 2 1 7-3 7H13c-4 0-6-5-3-7z" fill={C.terracotta} />
      <path d="M30 60c10 4 16 0 22-6M66 32c6 4 12 4 18 0M92 50c8 6 18 6 26 2" stroke={C.white} strokeWidth="5" />
      <rect x="62" y="92" width="26" height="36" rx="10" fill={C.forest} />
      <circle cx="82" cy="112" r="2" fill={C.mustard} stroke="none" />
      <rect x="32" y="88" width="22" height="20" rx="5" fill={glow ? C.mustard : C.white} />
      <rect x="96" y="88" width="22" height="20" rx="5" fill={glow ? C.mustard : C.white} />
      <path d="M43 88v20M32 98h22M107 88v20M96 98h22" strokeWidth="2" />
    </svg>
  );
}

export function HelpingHands(props: P) {
  return (
    <svg {...frame('0 0 150 120', props, 120 / 150)}>
      <path d="M75 58S50 44 50 28c0-8 6-13 12-13 5 0 10 3 13 8 3-5 8-8 13-8 6 0 12 5 12 13 0 16-25 30-25 30z" fill={C.terracotta} />
      <path d="M12 74c6-6 16-4 24 2l26 18c6 4 13 6 13 6v16H44c-12 0-22-5-30-14-6-8-7-21-2-28z" fill={C.peach} />
      <path d="M138 74c-6-6-16-4-24 2L88 94c-6 4-13 6-13 6v16h31c12 0 22-5 30-14 6-8 7-21 2-28z" fill={C.peach} />
      <path d="M30 84l10 6M120 84l-10 6" strokeOpacity=".5" />
    </svg>
  );
}

/** A small volunteer in a beanie and scarf, carrying a donation box. */
export function Volunteer({ jacket = C.forest, ...props }: P & { jacket?: string }) {
  return (
    <svg {...frame('0 0 120 170', props, 170 / 120)}>
      <path d="M46 132l-4 28h14l4-26M74 132l4 28H64l-4-26" fill={INK} />
      <rect x="34" y="70" width="52" height="66" rx="20" fill={jacket} />
      <circle cx="60" cy="46" r="24" fill={C.peach} />
      <path d="M36 42c0-16 11-26 24-26s24 10 24 26z" fill={C.terracotta} />
      <rect x="34" y="38" width="52" height="10" rx="5" fill={C.cream} />
      <circle cx="60" cy="14" r="7" fill={C.mustard} />
      <circle cx="51" cy="56" r="2" fill={INK} stroke="none" />
      <circle cx="69" cy="56" r="2" fill={INK} stroke="none" />
      <path d="M55 63c3 3 7 3 10 0" strokeWidth="2" />
      <circle cx="46" cy="62" r="3.5" fill={C.terracotta} stroke="none" opacity=".45" />
      <circle cx="74" cy="62" r="3.5" fill={C.terracotta} stroke="none" opacity=".45" />
      <path d="M38 72c14 8 30 8 44 0l2 10c-16 8-32 8-48 0z" fill={C.mustard} />
      <path d="M68 80l6 20 10-2-4-18" fill={C.mustard} />
      <rect x="28" y="96" width="64" height="42" rx="6" fill={C.card} />
      <path d="M52 96h16v42H52z" fill={C.cream} strokeWidth="2" />
      <path d="M26 104c-6 6-6 16 2 18M94 104c6 6 6 16-2 18" fill={jacket} />
    </svg>
  );
}

/** The landing page hero: a little winter town where warmth gets delivered. */
export function HeroScene(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 620 500" fill="none" aria-hidden {...props}>
      <path d="M70 120C110 40 250 10 360 40s230 70 230 190-60 220-230 240S40 420 30 300 40 170 70 120z" fill="#FBE8DA" />
      <circle cx="470" cy="100" r="40" fill={C.mustard} opacity=".55" />
      <Cloud x="60" y="70" width="130" height="70" />
      <Cloud x="410" y="40" width="96" height="52" />
      <path d="M24 418c90-40 180-54 290-40s190 36 290 8v52c0 18-12 30-30 30H54c-18 0-30-12-30-30z" fill={C.white} />
      <path d="M24 418c90-40 180-54 290-40s190 36 290 8" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M70 452c120-26 240-30 380-8" stroke={C.peach} strokeWidth="10" strokeLinecap="round" />
      <ShelterHouse x="380" y="210" width="210" height="196" />
      <DeliveryVan x="160" y="318" width="190" height="116" moving />
      <Volunteer x="44" y="226" width="118" height="168" />
      <FoldedBlanket x="250" y="226" width="112" height="86" />
      <motion.g animate={{ y: [0, -8, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}>
        <PuffyJacket x="300" y="96" width="96" height="100" color={C.forest} />
      </motion.g>
      <motion.g animate={{ y: [0, -10, 0], rotate: [-6, 4, -6] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
        <Mitten x="196" y="132" width="52" height="68" />
      </motion.g>
      <motion.g animate={{ y: [0, 8, 0] }} transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}>
        <Heart x="430" y="160" width="40" height="36" />
      </motion.g>
      <Snowflake x="236" y="40" width="22" height="22" stroke={C.terracotta} />
      <Snowflake x="540" y="180" width="18" height="18" stroke={C.forest} />
      <Snowflake x="120" y="190" width="16" height="16" stroke={C.mustard} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Smart Warmth module illustrations
// ---------------------------------------------------------------------------

/** Warmth Intelligence: a cosy thermometer with a little heart and a scarf. */
export function WarmthThermometer(props: P) {
  return (
    <svg {...frame('0 0 120 130', props, 130 / 120)}>
      <path d="M78 20c10 0 16 8 16 16" stroke={C.mustard} strokeWidth="4" />
      <path d="M86 10c16 2 24 14 22 28" stroke={C.mustard} strokeWidth="4" strokeOpacity=".5" />
      <rect x="40" y="12" width="28" height="78" rx="14" fill={C.white} />
      <circle cx="54" cy="100" r="20" fill={C.terracotta} />
      <rect x="49" y="40" width="10" height="60" rx="5" fill={C.terracotta} stroke="none" />
      <path d="M68 30h8M68 46h8M68 62h8" />
      <path d="M30 76c14 6 34 6 48 0l2 10c-17 7-35 7-52 0z" fill={C.forest} />
      <path d="M36 84l-4 18 9 2 4-17" fill={C.forest} />
      <path d="M46 98c0-4 5-7 8-2 3-5 8-2 8 2 0 5-8 9-8 9s-8-4-8-9z" fill={C.cream} strokeWidth="2" />
    </svg>
  );
}

/** Donation Rescue: a lifebuoy wrapped around a folded blanket. */
export function RescueRing(props: P) {
  return (
    <svg {...frame('0 0 130 130', props)}>
      <circle cx="65" cy="65" r="50" fill={C.white} />
      <path d="M65 15a50 50 0 0 1 35 15L85 45a28 28 0 0 0-20-8z" fill={C.terracotta} />
      <path d="M115 65a50 50 0 0 1-15 35L85 85a28 28 0 0 0 8-20z" fill={C.terracotta} />
      <path d="M65 115a50 50 0 0 1-35-15l15-15a28 28 0 0 0 20 8z" fill={C.terracotta} />
      <path d="M15 65a50 50 0 0 1 15-35l15 15a28 28 0 0 0-8 20z" fill={C.terracotta} />
      <circle cx="65" cy="65" r="28" fill={C.peach} />
      <rect x="44" y="52" width="42" height="12" rx="6" fill={C.mustard} />
      <rect x="42" y="63" width="46" height="13" rx="6.5" fill={C.forest} />
      <path d="M20 112c10-6 20-6 30 0s20 6 30 0 20-6 30 0" stroke={C.forest} strokeOpacity=".5" />
    </svg>
  );
}

/** Digital Blanket Passport: a little passport booklet with a QR tag. */
export function PassportBook(props: P) {
  return (
    <svg {...frame('0 0 130 130', props)}>
      <rect x="22" y="14" width="74" height="100" rx="10" fill={C.forest} />
      <rect x="30" y="22" width="58" height="84" rx="6" fill="none" stroke={C.mustard} strokeDasharray="4 4" />
      <circle cx="59" cy="50" r="14" fill={C.mustard} />
      <path d="M53 50h12M59 44v12" stroke={C.forest} strokeWidth="3" />
      <path d="M42 76h34M46 86h26" stroke={C.cream} />
      <g transform="rotate(10 96 86)">
        <rect x="76" y="62" width="40" height="44" rx="6" fill={C.white} />
        <rect x="82" y="68" width="10" height="10" fill={INK} stroke="none" />
        <rect x="100" y="68" width="10" height="10" fill={INK} stroke="none" />
        <rect x="82" y="86" width="10" height="10" fill={INK} stroke="none" />
        <path d="M100 88h4v4h6M104 96h6" strokeWidth="3" />
        <circle cx="96" cy="58" r="4" fill={C.terracotta} />
      </g>
    </svg>
  );
}

/** Warmth Recovery Radar: a radar dish finding forgotten bundles. */
export function RadarDish(props: P & { sweep?: boolean }) {
  const { sweep = true, ...rest } = props;
  return (
    <svg {...frame('0 0 130 130', rest)}>
      <circle cx="65" cy="65" r="52" fill={C.cream} />
      <circle cx="65" cy="65" r="36" fill="none" strokeOpacity=".35" />
      <circle cx="65" cy="65" r="18" fill="none" strokeOpacity=".35" />
      <motion.g
        style={{ transformOrigin: '65px 65px', transformBox: 'view-box' }}
        animate={sweep ? { rotate: 360 } : { rotate: 0 }}
        transition={sweep ? { duration: 5, ease: 'linear', repeat: Infinity } : undefined}
      >
        <path d="M65 65 65 13a52 52 0 0 1 45 26z" fill={C.mustard} fillOpacity=".55" stroke="none" />
        <path d="M65 65 65 13" stroke={C.mustard} strokeWidth="3" />
      </motion.g>
      <rect x="82" y="30" width="16" height="9" rx="4.5" fill={C.terracotta} strokeWidth="2" />
      <rect x="34" y="78" width="18" height="10" rx="5" fill={C.forest} strokeWidth="2" />
      <rect x="76" y="86" width="14" height="8" rx="4" fill={C.terracotta} strokeWidth="2" />
      <circle cx="65" cy="65" r="5" fill={INK} stroke="none" />
    </svg>
  );
}
