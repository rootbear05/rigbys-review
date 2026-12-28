// Notification center: everything the app told you (rewards, achievements, scans, reminders).
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { listNotifications, markAllRead, clearNotifications, deleteNotification, setNotificationRead } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { PixelIcon } from '@/components/PixelIcon';
import { Empty, confirmDialog } from '@/components/ui';

const KINDS = [
  { id: 'all', label: 'All' }, { id: 'unread', label: 'Unread' }, { id: 'achievement', label: 'Achievements' },
  { id: 'reward', label: 'Rewards' }, { id: 'info', label: 'Info' }, { id: 'warning', label: 'Warnings' },
];
const ICON: Record<string, string> = { achievement: 'star', reward: 'coin', warning: 'bell', error: 'bell', info: 'bell' };

function dayLabel(iso: string) {
  const d = new Date(iso), t = new Date();
  const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function NotificationsApp(_: AppProps) {
  const [kind, setKind] = useState('all');
  const items = useDbQuery(() => listNotifications(500), []) ?? [];
  const shown = items.filter((n) => kind === 'all' || (kind === 'unread' ? !n.read : n.kind === kind || (kind === 'warning' && n.kind === 'error')));
  const groups: { day: string; rows: typeof shown }[] = [];
  for (const n of shown) {
    const day = dayLabel(n.created_at);
    if (groups.at(-1)?.day !== day) groups.push({ day, rows: [] });
    groups.at(-1)!.rows.push(n);
  }
  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div className="row wrap" style={{ padding: 8, borderBottom: 'var(--px) solid var(--c-border)' }}>
        {KINDS.map((k) => <button key={k.id} className="chip" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
        <span className="grow" />
        <button className="btn sm" onClick={() => markAllRead()} disabled={!items.some((n) => !n.read)}>Mark all read</button>
        <button className="btn sm ghost" disabled={!items.length}
          onClick={async () => { if (await confirmDialog('Clear notifications?', 'All notifications will be removed.', { danger: true, okLabel: 'Clear' })) clearNotifications(); }}>Clear all</button>
      </div>
      <div className="grow" style={{ overflow: 'auto', padding: 8 }}>
        {!shown.length && <Empty title="All caught up" icon={<PixelIcon name="bell" size={36} />}>No notifications here.</Empty>}
        {groups.map((g) => (
          <section key={g.day}>
            <div className="hud tiny muted" style={{ margin: '8px 4px 4px' }}>{g.day}</div>
            <ul className="list">
              {g.rows.map((n) => (
                <li key={n.id} className="list-item" style={{ alignItems: 'flex-start', cursor: 'default' }}>
                  <PixelIcon name={ICON[n.kind] ?? 'bell'} size={20} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: n.read ? 400 : 700 }}>{n.title}</div>
                    {n.body && <div className="small muted">{n.body}</div>}
                    <div className="tiny muted">{new Date(n.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  <button className="btn sm ghost" onClick={() => setNotificationRead(n.id, !n.read)}>{n.read ? 'Mark unread' : 'Mark read'}</button>
                  <button className="btn sm ghost" aria-label={`Delete ${n.title}`} onClick={() => deleteNotification(n.id)}>✕</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
