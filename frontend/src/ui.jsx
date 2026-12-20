// The Strip is Handin's signature: one tick per unit of work, rose when done.
// Past 40 units the ticks become proportional so the strip never lies about progress.
const MAX_TICKS = 40;
export const Strip = ({ done, total, label }) => {
  const ticks = Math.min(total, MAX_TICKS);
  const filled = total > MAX_TICKS ? Math.round((done / total) * ticks) : done;
  return (
    <div role="img" aria-label={label || `${done} of ${total} done`} className="flex flex-wrap gap-1">
      {Array.from({ length: ticks }, (_, i) => (
        <span key={i} className={`h-6 w-2.5 rounded-full transition-colors ${i < filled ? 'bg-rose' : 'bg-spruce/15'}`} />
      ))}
      {total === 0 && <span className="text-sm text-moss">Nothing yet</span>}
    </div>
  );
};

// Horizontal bar chart with no chart library: each row is label, bar, value.
export const Bars = ({ rows }) => (
  <div className="space-y-3">
    {rows.map((r) => {
      const pct = r.total ? Math.round((r.value / r.total) * 100) : 0;
      return (
        <div key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-3 text-sm">
          <span className="truncate font-semibold" title={r.label}>{r.label}</span>
          <div className="h-3 rounded-full bg-spruce/10 overflow-hidden" role="img" aria-label={`${r.label}: ${pct}%`}>
            <div className={`h-full rounded-full ${pct === 100 ? 'bg-rose' : 'bg-moss'}`} style={{ width: `${pct}%` }} />
          </div>
          <span className="text-right tabular-nums text-moss">{r.value}/{r.total} · {pct}%</span>
        </div>
      );
    })}
  </div>
);

// Ring for a single headline percentage.
export const Ring = ({ value, total, label }) => {
  const pct = total ? value / total : 0, R = 42, C = 2 * Math.PI * R;
  return (
    <figure className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90" role="img" aria-label={`${label}: ${Math.round(pct * 100)}%`}>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-spruce/10" />
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" strokeLinecap="round" className="stroke-rose"
          strokeDasharray={`${pct * C} ${C}`} />
      </svg>
      <figcaption><div className="font-display text-3xl font-bold">{Math.round(pct * 100)}%</div><div className="text-sm text-moss">{label}</div></figcaption>
    </figure>
  );
};

export const Stat = ({ value, label }) => (
  <div className="bg-paper border border-spruce/15 rounded-xl px-4 py-3">
    <div className="font-display text-3xl font-bold">{value}</div>
    <div className="text-xs uppercase tracking-wide text-moss">{label}</div>
  </div>
);

export const Panel = ({ className = '', children }) => (
  <section className={`bg-paper border border-spruce/15 rounded-[4px_28px_4px_4px] p-5 md:p-6 ${className}`}>{children}</section>
);
export const Btn = ({ kind = 'solid', className = '', ...p }) => (
  <button
    {...p}
    className={`px-4 py-2 text-sm font-semibold rounded-full disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
      kind === 'solid' ? 'bg-spruce text-celadon hover:bg-moss' : kind === 'rose' ? 'bg-rose text-white hover:bg-spruce' : 'border border-spruce/30 hover:bg-spruce/10'
    } ${className}`}
  />
);
export const Field = ({ label, ...p }) => (
  <label className="block text-sm font-semibold">
    {label}
    <input {...p} className="mt-1 w-full rounded-md border border-spruce/30 bg-white px-3 py-2 font-normal" />
  </label>
);
export const Err = ({ msg }) => (msg ? <p role="alert" className="text-sm font-semibold text-rose">{msg}</p> : null);
export const Loading = () => <p className="text-sm text-moss" aria-live="polite">Loading…</p>;
export const fmt = (d) => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
