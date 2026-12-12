export function StackedBreakdownCard({ title, segments, emptyText = 'No recorded data for this range.' }) {
  const total = segments.reduce((sum, seg) => sum + (Number(seg.value) || 0), 0);

  return (
    <div className="analytics-card">
      <div className="analytics-card-title">{title}</div>
      {total <= 0 ? (
        <p className="auth-subtitle">{emptyText}</p>
      ) : (
        <>
          <div className="stacked-bar-track" role="img" aria-label={title}>
            {segments.map((seg) => {
              const pct = ((Number(seg.value) || 0) / total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={seg.label}
                  className={`stacked-bar-segment ${seg.colorClass}`}
                  style={{ width: `${pct}%` }}
                  title={`${seg.label}: ${seg.displayValue ?? seg.value}`}
                />
              );
            })}
          </div>
          <div className="analytics-legend">
            {segments.map((seg) => (
              <span key={seg.label} className="legend-item">
                <span className={`legend-dot ${seg.colorClass}`} aria-hidden="true" />
                <span>
                  {seg.label}: <strong>{seg.displayValue ?? seg.value}</strong>
                </span>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function HorizontalBarCard({ title, items, emptyText = 'No breakdown data available.' }) {
  const maxVal = items.reduce((max, item) => Math.max(max, Number(item.value) || 0), 0);

  return (
    <div className="analytics-card">
      <div className="analytics-card-title">{title}</div>
      {items.length === 0 || maxVal <= 0 ? (
        <p className="auth-subtitle">{emptyText}</p>
      ) : (
        <div className="horizontal-bars">
          {items.map((item) => {
            const pct = Math.max(2, ((Number(item.value) || 0) / maxVal) * 100);
            return (
              <div key={item.label} className="horizontal-bar-row">
                <div className="horizontal-bar-meta">
                  <span>{item.label}</span>
                  <strong>{item.displayValue ?? item.value}</strong>
                </div>
                <div className="horizontal-bar-track">
                  <div
                    className={`horizontal-bar-fill ${item.colorClass || 'bar-fill-accent'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
