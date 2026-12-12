import './HomeRefresh.css';

export function HomeOpening({ onEnd }: { onEnd: () => void }) {
  return (
    <div className="home-opening" aria-hidden="true" onAnimationEnd={event => {
      if (event.target === event.currentTarget) onEnd();
    }}>
      <img src="/logo-mark-cream.png" alt="" width="176" height="176" fetchPriority="high" />
    </div>
  );
}
