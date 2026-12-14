/**
 * Echo, the tutor's mascot: a speech bubble with a face. It is also the
 * microphone in Talk, so its mood shows the conversation's state:
 * speaking (tangerine, mouth moving), listening (mint, looking at you),
 * hearing (mint, sound waves), thinking (violet, dots), happy, sad.
 */
export type Mood = "idle" | "speaking" | "listening" | "hearing" | "thinking" | "happy" | "sad";

export default function Echo({ mood = "idle", className = "" }: { mood?: Mood; className?: string }) {
  const smile = mood === "happy" || mood === "idle" || mood === "listening" || mood === "hearing";
  return (
    <svg className={`echo ${mood} ${className}`} viewBox="0 0 120 120" aria-hidden="true">
      <g className="whole">
        {/* body: a rounded speech bubble with its tail at the bottom left */}
        <path
          className="body"
          strokeWidth="5"
          strokeLinejoin="round"
          d="M44 10H76A34 34 0 0 1 110 44V56A34 34 0 0 1 76 90H52L28 110L32 86A34 34 0 0 1 10 56V44A34 34 0 0 1 44 10Z"
        />
        <ellipse cx="40" cy="26" rx="13" ry="6" fill="#fff" opacity="0.28" transform="rotate(-18 40 26)" />
        {/* eyes */}
        <ellipse cx="45" cy="48" rx="10" ry="12" fill="#fff" />
        <ellipse cx="75" cy="48" rx="10" ry="12" fill="#fff" />
        <g className="pupils">
          <circle cx="46" cy="50" r="5.5" fill="#120e26" />
          <circle cx="76" cy="50" r="5.5" fill="#120e26" />
          <circle cx="48" cy="47.5" r="1.8" fill="#fff" />
          <circle cx="78" cy="47.5" r="1.8" fill="#fff" />
        </g>
        <g className="lids" fill="var(--body)">
          <ellipse cx="45" cy="48" rx="11" ry="13" />
          <ellipse cx="75" cy="48" rx="11" ry="13" />
        </g>
        {/* cheeks */}
        <circle cx="32" cy="64" r="5" fill="#ff5c7a" opacity="0.35" />
        <circle cx="88" cy="64" r="5" fill="#ff5c7a" opacity="0.35" />
        {/* mouth */}
        {mood === "speaking" ? (
          <ellipse className="mouth" cx="60" cy="72" rx="9" ry="7" fill="#120e26" />
        ) : mood === "sad" ? (
          <path d="M50 76Q60 68 70 76" stroke="#120e26" strokeWidth="4" fill="none" strokeLinecap="round" />
        ) : mood === "thinking" ? (
          <circle cx="64" cy="72" r="3.5" fill="#120e26" />
        ) : smile ? (
          <path d="M49 68Q60 80 71 68Z" fill="#120e26" stroke="#120e26" strokeWidth="2" strokeLinejoin="round" />
        ) : null}
        {/* sound waves while it hears you */}
        <g className="waves" fill="none" strokeWidth="4" strokeLinecap="round">
          <path d="M116 40Q122 50 116 60" />
          <path d="M124 34Q133 50 124 66" />
          <path d="M132 28Q144 50 132 72" />
        </g>
        {/* thinking dots */}
        <g className="dots">
          <circle cx="96" cy="8" r="4" />
          <circle cx="107" cy="4" r="4" />
          <circle cx="118" cy="0" r="4" />
        </g>
      </g>
    </svg>
  );
}
