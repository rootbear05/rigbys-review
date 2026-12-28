// The "Cassette skin": a pixel cassette tape whose reels turn while music plays, with the song on its label.
// Shown in place of the album art in the Music app, the board's music widget and the floating player.
import './cassette.css';

export function Cassette({ playing, label, size = 12 }: { playing: boolean; label?: string; size?: number }) {
  return (
    <div className={`cassette ${playing ? 'playing' : ''}`} style={{ fontSize: size }} aria-hidden>
      <span className="cassette-screw tl" /><span className="cassette-screw tr" />
      <div className="cassette-label"><span>{label || 'STUDY MIX'}</span></div>
      <div className="cassette-window">
        <span className="cassette-reel" /><span className="cassette-tape" /><span className="cassette-reel" />
      </div>
      <div className="cassette-foot" />
    </div>
  );
}
