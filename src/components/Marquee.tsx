/** A song title that loops sideways when it is too long, starting with the text in view. */
export function Marquee({ text, on }: { text: string; on: boolean }) {
  if (!on) return <span className="mq-static">{text}</span>;
  return <span className="mq" title={text}><span className="mq-track"><span>{text}</span><span aria-hidden>{text}</span></span></span>;
}
