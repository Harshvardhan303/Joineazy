// The Strip is Handin's signature: one tick per unit of work, rose when done.
export const Strip = ({ done, total, label }) => (
  <div role="img" aria-label={label || `${done} of ${total} done`} className="flex flex-wrap gap-1">
    {Array.from({ length: Math.min(total, 40) }, (_, i) => (
      <span key={i} className={`h-6 w-2.5 rounded-full transition-colors ${i < done ? 'bg-rose' : 'bg-spruce/15'}`} />
    ))}
    {total === 0 && <span className="text-sm text-moss">Nothing yet</span>}
  </div>
);
export const Panel = ({ className = '', children }) => (
  <section className={`bg-paper border border-spruce/15 rounded-[4px_28px_4px_4px] p-5 md:p-6 ${className}`}>{children}</section>
);
export const Btn = ({ kind = 'solid', className = '', ...p }) => (
  <button
    {...p}
    className={`px-4 py-2 text-sm font-semibold rounded-full disabled:opacity-50 transition-colors ${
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
export const fmt = (d) => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
