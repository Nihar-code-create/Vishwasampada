// Shown while a list page's first fetch is in flight — same card shape as
// the real grid so nothing jumps when data arrives.
export default function SkeletonGrid({ count = 8 }) {
  return (
    <div className="grid grid-cards">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass" style={{ overflow: 'hidden' }}>
          <div className="skeleton" style={{ aspectRatio: '1 / 1' }} />
          <div style={{ padding: 14 }}>
            <div className="skeleton" style={{ height: 14, width: '70%', marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 12, width: '45%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}
