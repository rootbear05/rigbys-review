// Small single-series SVG charts with hover tooltips and a table view.
// Marks use --c-chart; text stays in text tokens; grid/axes are recessive.
import { useState, type ReactNode } from 'react';

interface Datum { label: string; value: number; tip?: string }

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function ChartFrame({ title, children, table }: { title: string; children: ReactNode; table: { label: string; value: string }[] }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className="chart-box" style={{ margin: 0, position: 'relative' }}>
      <div className="row between"><h4>{title}</h4><button className="btn sm ghost" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable} hidden={!table.length}>{showTable ? 'Chart' : 'Table'}</button></div>
      {showTable ? (
        <div style={{ maxHeight: 220, overflow: 'auto' }}>
          <table className="table"><tbody>{table.map((r, i) => <tr key={i}><td>{r.label}</td><td style={{ textAlign: 'right' }}>{r.value}</td></tr>)}</tbody></table>
        </div>
      ) : children}
    </figure>
  );
}

/** `least`: how high the scale goes at least, so that small numbers do not look big */
export function BarChart({ title, data, height = 170, format = (v: number) => String(v), every = 1, least = 0 }: { title: string; data: Datum[]; height?: number; format?: (v: number) => string; every?: number; least?: number }) {
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);
  const padL = 34, padB = 20, padT = 8;
  const max = niceMax(Math.max(...data.map((d) => d.value), least));
  const innerW = w - padL - 4, innerH = height - padB - padT;
  const bw = innerW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(28, bw - 2)); // 2px gap between bars
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  return (
    <ChartFrame title={title} table={data.map((d) => ({ label: d.label, value: format(d.value) }))}>
      <div ref={(el) => { if (el && el.clientWidth && Math.abs(el.clientWidth - w) > 4) setW(el.clientWidth); }} style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
        <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={title}>
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={padL} x2={w - 4} y1={y(max * f)} y2={y(max * f)} stroke="var(--c-secondary)" strokeWidth={1} />
              <text x={padL - 4} y={y(max * f) + 4} textAnchor="end" fontSize={10} fill="var(--c-muted)">{format(max * f)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = padL + i * bw + (bw - barW) / 2;
            const h = Math.max(0, padT + innerH - y(d.value));
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect x={padL + i * bw} y={padT} width={bw} height={innerH} fill="transparent" />
                {h > 0 && <path d={`M${x},${padT + innerH} V${y(d.value) + r} Q${x},${y(d.value)} ${x + r},${y(d.value)} H${x + barW - r} Q${x + barW},${y(d.value)} ${x + barW},${y(d.value) + r} V${padT + innerH} Z`}
                  fill="var(--c-chart)" opacity={hover === null || hover === i ? 1 : 0.55} />}
                {i % every === 0 && <text x={padL + i * bw + bw / 2} y={height - 5} textAnchor="middle" fontSize={10} fill="var(--c-muted)">{d.label}</text>}
              </g>
            );
          })}
          <line x1={padL} x2={w - 4} y1={padT + innerH} y2={padT + innerH} stroke="var(--c-border)" strokeWidth={1} />
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: Math.min(w - 120, padL + hover * bw), top: Math.max(0, y(data[hover].value) - 30) }}>
            <strong>{data[hover].tip ?? data[hover].label}</strong> · {format(data[hover].value)}
          </div>
        )}
      </div>
    </ChartFrame>
  );
}

export function LineChart({ title, data, height = 170, format = (v: number) => String(v), maxValue }: { title: string; data: Datum[]; height?: number; format?: (v: number) => string; maxValue?: number }) {
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);
  const padL = 34, padB = 20, padT = 10;
  const max = maxValue ?? niceMax(Math.max(...data.map((d) => d.value), 0));
  const innerW = w - padL - 10, innerH = height - padB - padT;
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(' ');
  if (!data.length) return <ChartFrame title={title} table={[]}><div className="small muted">Nothing yet.</div></ChartFrame>;
  return (
    <ChartFrame title={title} table={data.map((d) => ({ label: d.label, value: format(d.value) }))}>
      <div ref={(el) => { if (el && el.clientWidth && Math.abs(el.clientWidth - w) > 4) setW(el.clientWidth); }} style={{ position: 'relative' }}
        onMouseMove={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const px = e.clientX - r.left; const i = Math.round(((px - padL) / innerW) * (data.length - 1)); setHover(Math.max(0, Math.min(data.length - 1, i))); }}
        onMouseLeave={() => setHover(null)}>
        <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={title}>
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={padL} x2={w - 10} y1={y(max * f)} y2={y(max * f)} stroke="var(--c-secondary)" strokeWidth={1} />
              <text x={padL - 4} y={y(max * f) + 4} textAnchor="end" fontSize={10} fill="var(--c-muted)">{format(max * f)}</text>
            </g>
          ))}
          {data.length > 0 && <path d={path} fill="none" stroke="var(--c-chart)" strokeWidth={2} strokeLinejoin="round" />}
          {data.length > 0 && <circle cx={x(data.length - 1)} cy={y(data[data.length - 1].value)} r={4} fill="var(--c-chart)" stroke="var(--c-card)" strokeWidth={2} />}
          {hover !== null && data[hover] && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--c-muted)" strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(data[hover].value)} r={5} fill="var(--c-chart)" stroke="var(--c-card)" strokeWidth={2} />
            </>
          )}
          {data.map((d, i) => (i === 0 || i === data.length - 1) && <text key={i} x={x(i)} y={height - 5} textAnchor={data.length === 1 ? 'middle' : i === 0 ? 'start' : 'end'} fontSize={10} fill="var(--c-muted)">{d.label}</text>)}
        </svg>
        {hover !== null && data[hover] && (
          <div className="chart-tip" style={{ left: Math.min(w - 140, Math.max(0, x(hover) - 40)), top: 0 }}><strong>{data[hover].tip ?? data[hover].label}</strong> · {format(data[hover].value)}</div>
        )}
      </div>
    </ChartFrame>
  );
}

/** Horizontal bars for ranked lists (e.g. topic mastery). Value is 0..1. */
export function MeterList({ title, rows }: { title: string; rows: { label: string; value: number; sub?: string }[] }) {
  return (
    <ChartFrame title={title} table={rows.map((r) => ({ label: r.label, value: `${Math.round(r.value * 100)}%` }))}>
      <div className="col" style={{ gap: 6 }}>
        {rows.map((r, i) => (
          <div key={i} title={`${r.label}: ${Math.round(r.value * 100)}%${r.sub ? ` · ${r.sub}` : ''}`}>
            <div className="row between small"><span>{r.label}</span><span className="muted">{Math.round(r.value * 100)}%</span></div>
            <div style={{ height: 8, background: 'var(--c-secondary)', borderRadius: 4 }}>
              <div style={{ width: `${Math.max(0, Math.min(1, r.value)) * 100}%`, height: '100%', background: 'var(--c-chart)', borderRadius: 4 }} />
            </div>
          </div>
        ))}
        {!rows.length && <div className="small muted">Nothing yet.</div>}
      </div>
    </ChartFrame>
  );
}
