import { useEffect, useState } from 'react';
import type { Activity } from '../../shared/domain';
import { timeAgo } from '../lib/format';
import { IconAlert, IconBox, IconCheck, IconRoute, IconShield } from './Icons';

function iconFor(a: Activity) {
  if (a.severity === 'CONFLICT') return <IconShield size={15} />;
  if (a.severity === 'WARNING') return <IconAlert size={15} />;
  if (a.type === 'DELIVERY' || a.type === 'CLAIM') return <IconCheck size={15} />;
  if (a.type === 'PICKUP' || a.type === 'REROUTE') return <IconRoute size={15} />;
  return <IconBox size={15} />;
}

export function ActivityFeed({ items, limit = 30 }: { items: Activity[]; limit?: number }) {
  // re-render every 30s so "x min ago" stays fresh
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);

  if (!items.length) return <p className="muted pad">No activity yet.</p>;
  return (
    <ol className="feed">
      {items.slice(0, limit).map((a) => (
        <li key={a.id} className={`feed-item sev-${a.severity.toLowerCase()}`}>
          <span className="feed-icon">{iconFor(a)}</span>
          <div>
            <p>{a.message}</p>
            <time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time>
          </div>
        </li>
      ))}
    </ol>
  );
}
