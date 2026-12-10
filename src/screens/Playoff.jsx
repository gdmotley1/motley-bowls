/**
 * The Playoff bracket. A full bracket filled in before the first round (Grant, 2026-12-10),
 * later rounds worth more. The layout and how you pick are being designed with Grant, so
 * until he picks one this screen only says what is coming and when.
 */
export default function Playoff({ onNavigate }) {
  return (
    <div className="jb">
      <div className="jb-wall">
        <div className="jb-strip">
          <span>College Football Playoff</span>
        </div>
        <section className="jb-empty">
          <h2>Bracket coming soon</h2>
          <p>
            Fill out the whole bracket, champion included, before the first round kicks off
            Friday, Dec 18. Later rounds count for more.
          </p>
          <button className="btn btn--led" onClick={() => onNavigate?.('picks')}>
            Back to the bowls
          </button>
        </section>
      </div>
    </div>
  )
}
