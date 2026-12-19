import { useEffect, type ReactNode } from 'react';
import type { BundleStatus, ClaimStatus, ShelterNeed, Urgency } from '../../shared/domain';
import { remainingOf } from '../../shared/domain';
import { BUNDLE_STATUS_LABEL, CLAIM_STATUS_LABEL, URGENCY_LABEL } from '../lib/format';
import { useApp } from '../state/AppContext';
import { IconAlert, IconCheck, IconShield, IconX } from './Icons';

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  return <span className={`badge urgency-${urgency.toLowerCase()}`}>{URGENCY_LABEL[urgency]}</span>;
}

export function BundleStatusBadge({ status }: { status: BundleStatus }) {
  return <span className={`badge bstatus-${status.toLowerCase()}`}>{BUNDLE_STATUS_LABEL[status]}</span>;
}

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  return <span className={`badge cstatus-${status.toLowerCase()}`}>{CLAIM_STATUS_LABEL[status]}</span>;
}

/**
 * Segmented bar: delivered (green) | on the way (blue) | still needed (grey).
 * When a shelter reduced its request below what is on the way, the overflow shows in red.
 */
export function NeedProgress({ need, compact }: { need: ShelterNeed; compact?: boolean }) {
  const remaining = remainingOf(need);
  const over = Math.max(0, -remaining);
  const total = Math.max(need.requested, need.fulfilled + need.pledged, 1);
  const pct = (n: number) => `${(n / total) * 100}%`;
  const pledgedInside = Math.max(0, need.pledged - over);
  return (
    <div className={`need-progress ${compact ? 'compact' : ''}`}>
      <div className="bar" role="img" aria-label={`${need.fulfilled} delivered, ${need.pledged} on the way, ${Math.max(0, remaining)} still needed of ${need.requested}`}>
        <span className="seg delivered" style={{ width: pct(need.fulfilled) }} />
        <span className="seg pledged" style={{ width: pct(pledgedInside) }} />
        {over > 0 && <span className="seg over" style={{ width: pct(over) }} />}
      </div>
      {!compact && (
        <div className="legend">
          <span><i className="dot delivered" />{need.fulfilled} delivered</span>
          <span><i className="dot pledged" />{need.pledged} on the way</span>
          {remaining > 0 ? (
            <span><i className="dot open" />{remaining} still needed</span>
          ) : over > 0 ? (
            <span className="over-text"><i className="dot over" />{over} more than needed</span>
          ) : (
            <span className="ok-text"><IconCheck size={13} /> covered</span>
          )}
        </div>
      )}
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children, width = 560 }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <span className="toast-icon">{t.tone === 'success' ? <IconCheck /> : t.tone === 'warning' ? <IconShield /> : <IconAlert />}</span>
          <div>
            <strong>{t.title}</strong>
            <p>{t.message}</p>
          </div>
          <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            <IconX size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}

export function SectionHead({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="section-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="section-actions">{actions}</div>}
    </div>
  );
}
