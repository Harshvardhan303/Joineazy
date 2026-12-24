// Shared UI kit for Handin: progress visualization, badges, animated feedback, and forms.
const MAX_TICKS = 40;

export const Strip = ({ done, total, label }) => {
  const ticks = Math.min(total, MAX_TICKS);
  const filled = total > MAX_TICKS ? Math.round((done / total) * ticks) : done;
  return (
    <div role="img" aria-label={label || `${done} of ${total} done`} className="flex flex-wrap gap-1">
      {Array.from({ length: ticks }, (_, i) => (
        <span key={i} className={`h-5 w-2.5 rounded-full transition-colors duration-300 ${i < filled ? 'bg-rose' : 'bg-spruce/15'}`} />
      ))}
      {total === 0 && <span className="text-sm text-moss">Nothing yet</span>}
    </div>
  );
};

export const ProgressBar = ({ done, total, label }) => {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="space-y-1">
      {label && (
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-moss">{label}</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
      )}
      <div className="h-2.5 w-full rounded-full bg-spruce/10 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label || `${pct}% complete`}>
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${pct === 100 ? 'bg-rose' : 'bg-moss'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const Spinner = ({ className = 'h-4 w-4' }) => (
  <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
    <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const CheckIcon = ({ className = 'h-4 w-4' }) => (
  <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M4.5 10.5L8.2 14.2L15.5 6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="check-path" />
  </svg>
);

export const Badge = ({ tone = 'neutral', icon = false, animate = false, children }) => {
  const styles = {
    rose: 'bg-rose text-white',
    citron: 'bg-citron text-spruce',
    spruce: 'bg-spruce text-celadon',
    moss: 'bg-moss/15 text-spruce border border-moss/30',
    neutral: 'border border-spruce/30 text-spruce bg-white/60',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-semibold whitespace-nowrap ${styles[tone] || styles.neutral} ${animate ? 'animate-pop' : ''}`}>
      {icon && <CheckIcon className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
};

export const Toast = ({ msg, onClose }) => {
  if (!msg) return null;
  return (
    <div role="status" aria-live="polite" className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full bg-spruce text-celadon px-5 py-3 text-sm font-semibold shadow-lg animate-pop">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose text-white"><CheckIcon className="h-3.5 w-3.5" /></span>
      <span>{msg}</span>
      {onClose && <button type="button" onClick={onClose} className="ml-2 text-celadon/70 hover:text-white" aria-label="Dismiss">✕</button>}
    </div>
  );
};

export const SkeletonCards = ({ count = 3 }) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="bg-paper border border-spruce/10 rounded-[4px_28px_4px_4px] p-6 space-y-3 animate-pulse">
        <div className="h-4 w-20 rounded bg-spruce/15" />
        <div className="h-6 w-3/4 rounded bg-spruce/15" />
        <div className="h-3 w-full rounded bg-spruce/10" />
        <div className="h-2.5 w-full rounded-full bg-spruce/10 mt-4" />
      </div>
    ))}
  </div>
);

// Horizontal bar chart with no chart library: each row is label, bar, value.
export const Bars = ({ rows }) => (
  <div className="space-y-3">
    {rows.map((r) => {
      const pct = r.total ? Math.round((r.value / r.total) * 100) : 0;
      return (
        <div key={r.key} className="grid grid-cols-[minmax(0,9.5rem)_1fr_5rem] items-center gap-3 text-sm">
          <span className="truncate font-semibold" title={r.label}>{r.label}</span>
          <div className="h-3 rounded-full bg-spruce/10 overflow-hidden" role="img" aria-label={`${r.label}: ${pct}%`}>
            <div className={`h-full rounded-full transition-all duration-500 ease-out ${pct === 100 ? 'bg-rose' : 'bg-moss'}`} style={{ width: `${pct}%` }} />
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
      <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90 shrink-0" role="img" aria-label={`${label}: ${Math.round(pct * 100)}%`}>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-spruce/10" />
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" strokeLinecap="round" className="stroke-rose transition-all duration-500"
          strokeDasharray={`${pct * C} ${C}`} />
      </svg>
      <figcaption><div className="font-display text-3xl font-bold">{Math.round(pct * 100)}%</div><div className="text-sm text-moss">{label}</div></figcaption>
    </figure>
  );
};

export const Stat = ({ value, label }) => (
  <div className="bg-paper border border-spruce/15 rounded-xl px-4 py-3 animate-fade-up">
    <div className="font-display text-3xl font-bold tabular-nums">{value}</div>
    <div className="text-xs uppercase tracking-wide text-moss">{label}</div>
  </div>
);

export const Panel = ({ className = '', children }) => (
  <section className={`bg-paper border border-spruce/15 rounded-[4px_28px_4px_4px] p-5 md:p-6 animate-fade-up ${className}`}>{children}</section>
);

export const Btn = ({ kind = 'solid', busy = false, className = '', children, ...p }) => (
  <button
    {...p}
    disabled={busy || p.disabled}
    className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-full disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
      kind === 'solid' ? 'bg-spruce text-celadon hover:bg-moss' : kind === 'rose' ? 'bg-rose text-white hover:bg-spruce' : 'border border-spruce/30 hover:bg-spruce/10'
    } ${className}`}
  >
    {busy && <Spinner className="h-3.5 w-3.5" />}
    {children}
  </button>
);

export const Field = ({ label, id, name, hint, error, ...p }) => {
  const slug = id || name || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <label htmlFor={slug} className="block text-sm font-semibold">
      {label}
      <input
        id={slug}
        name={name || slug}
        aria-invalid={error ? 'true' : undefined}
        {...p}
        className={`mt-1 w-full rounded-md border bg-white px-3 py-2 font-normal transition-colors ${
          error ? 'border-rose focus:border-rose' : 'border-spruce/30 focus:border-spruce'
        }`}
      />
      {error ? <span className="mt-1 block text-xs font-medium text-rose">{error}</span>
        : hint ? <span className="mt-1 block text-xs font-normal text-moss">{hint}</span> : null}
    </label>
  );
};

export const Err = ({ msg }) => (msg ? <p role="alert" className="rounded-md bg-rose/10 border border-rose/30 px-3 py-2 text-sm font-semibold text-rose animate-fade-up">{msg}</p> : null);
export const Loading = () => <div className="flex items-center gap-2 text-sm text-moss" aria-live="polite"><Spinner /><span>Loading…</span></div>;
export const fmt = (d) => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const timeLeft = (d) => {
  const diff = new Date(d).getTime() - Date.now();
  const hrs = Math.round(Math.abs(diff) / 36e5);
  const label = hrs >= 48 ? `${Math.round(hrs / 24)}d` : hrs >= 1 ? `${hrs}h` : 'under 1h';
  return diff >= 0 ? `Due in ${label}` : `Overdue by ${label}`;
};
