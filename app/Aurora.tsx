/**
 * The night sky behind every screen: soft colour fields in Echo's two voice
 * colours and violet, with a scatter of stars. Static on purpose: the glass
 * panels blur what's behind them, and moving that every frame stalls phones.
 */
export default function Aurora() {
  return (
    <div className="aurora" aria-hidden="true">
      <i className="a1" />
      <i className="a2" />
      <i className="a3" />
      <i className="stars" />
    </div>
  );
}
