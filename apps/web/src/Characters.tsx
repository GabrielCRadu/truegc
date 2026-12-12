// The five studio agents, drawn as spheres with eyes, hands and their own tools.
// All motion is CSS (studio.css) and only runs in the matching state.
import type { AgentState } from "./Agents";

export type Role = "Quality" | "Safety" | "Criteria" | "Ranking" | "Editor";

export const COLOR: Record<Role, string> = {
  Quality: "var(--poster-1)",
  Safety: "var(--poster-2)",
  Criteria: "var(--accent-1)",
  Ranking: "var(--accent-2)",
  Editor: "var(--poster-3)",
};

const INK = "#09090b";
const CREAM = "#f2f2f2";
const METAL = "#3f3f46";

function Face({ state }: { state: AgentState }) {
  const line = { stroke: INK, strokeWidth: 4, strokeLinecap: "round" as const, fill: "none" };
  if (state === "idle")
    return (
      <g>
        <path d="M80 92q8 6 16 0M112 92q8 6 16 0" {...line} />
        <circle cx="104" cy="112" r="4" fill={INK} />
      </g>
    );
  if (state === "done")
    return (
      <g>
        <path d="M79 94q9-13 18 0M111 94q9-13 18 0" {...line} />
        <path d="M90 108q14 14 28 0" {...line} />
      </g>
    );
  if (state === "error")
    return (
      <g>
        <path d="M82 84l12 12M94 84l-12 12M114 84l12 12M126 84l-12 12" {...line} />
        <path d="M92 116q12-10 24 0" {...line} />
      </g>
    );
  return (
    <g>
      <g className="blink">
        <circle cx="88" cy="90" r="11" fill="#fff" />
        <circle cx="120" cy="90" r="11" fill="#fff" />
        <g className="look" fill={INK}>
          <circle cx="88" cy="91" r="5.5" />
          <circle cx="120" cy="91" r="5.5" />
          <circle cx="90" cy="89" r="1.800" fill="#fff" />
          <circle cx="122" cy="89" r="1.800" fill="#fff" />
        </g>
      </g>
      <path d="M96 112h16" {...line} />
    </g>
  );
}

const Hand = ({ x, y, role }: { x: number; y: number; role: Role }) => (
  <g>
    <circle cx={x} cy={y} r="11" fill={COLOR[role]} />
    <circle cx={x} cy={y} r="11" fill="#000" opacity="0.18" />
  </g>
);

/** Films the clip and inspects the lens: flash, recording light. */
function Camera() {
  return (
    <g className="tool-camera">
      <rect x="112" y="124" width="62" height="40" rx="8" fill={METAL} />
      <rect x="120" y="115" width="22" height="12" rx="3" fill={METAL} />
      <circle cx="140" cy="144" r="15" fill={INK} stroke={CREAM} strokeWidth="3" />
      <circle className="lens" cx="140" cy="144" r="6" fill="#e4e4e7" />
      <circle className="rec" cx="165" cy="132" r="3.500" fill="#a3a3a8" />
      <path className="flash" d="M158 112l5-12M168 116l12-8M150 110l-2-13" stroke={CREAM} strokeWidth="4" strokeLinecap="round" />
      <Hand x={114} y={156} role="Quality" />
      <Hand x={174} y={150} role="Quality" />
    </g>
  );
}

/** Guard with a helmet, a shield and a scanning torch. */
function Shield() {
  return (
    <g>
      <path d="M62 66q4-42 42-42t42 42q-42-14-84 0z" fill={METAL} />
      <rect x="99" y="18" width="10" height="12" rx="4" fill="#a3a3a8" className="siren" />
      <path className="beam" d="M160 122L206 92v52z" fill={CREAM} opacity="0" />
      <rect x="148" y="114" width="16" height="24" rx="4" fill={METAL} />
      <g className="tool-shield">
        <path d="M28 112l24-9 24 9v18q-2 24-24 34-22-10-24-34z" fill={CREAM} />
        <path d="M41 132l8 8 15-17" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
        <Hand x={74} y={142} role="Safety" />
      </g>
      <Hand x={155} y={138} role="Safety" />
    </g>
  );
}

/** Reads the brief with glasses and ticks each line. */
function Clipboard() {
  return (
    <g>
      <g fill="none" stroke={INK} strokeWidth="3">
        <circle cx="88" cy="90" r="17" />
        <circle cx="120" cy="90" r="17" />
        <path d="M105 90h-2" />
      </g>
      <g className="tool-board">
        <rect x="70" y="122" width="62" height="56" rx="5" fill={CREAM} />
        <rect x="88" y="117" width="26" height="10" rx="3" fill={METAL} />
        {[138, 151, 164].map((y, i) => (
          <g key={y}>
            <path d={`M92 ${y}h30`} stroke={METAL} strokeWidth="3" strokeLinecap="round" />
            <path className={`tick tick-${i}`} d={`M78 ${y}l4 4 7-8`} stroke="#3f3f46" strokeWidth="3.500" fill="none" strokeLinecap="round" />
          </g>
        ))}
        <Hand x={70} y={156} role="Criteria" />
      </g>
      <g className="tool-pen">
        <path d="M134 158l24-30" stroke={METAL} strokeWidth="7" strokeLinecap="round" />
        <path d="M134 158l-4 6" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <Hand x={146} y={146} role="Criteria" />
      </g>
    </g>
  );
}

/** Sorts the clips onto a podium, under a crown. */
function Podium() {
  return (
    <g>
      <path className="crown" d="M82 48l4-22 12 12 8-18 8 18 12-12 4 22z" fill="#d4d4d8" />
      <g fill={METAL}>
        <rect x="38" y="164" width="42" height="24" />
        <rect x="82" y="150" width="44" height="38" />
        <rect x="128" y="172" width="42" height="16" />
      </g>
      <g fontSize="13" fontWeight="800" fill={CREAM} textAnchor="middle">
        <text x="59" y="181">2</text>
        <text x="104" y="174">1</text>
        <text x="149" y="185">3</text>
      </g>
      <g className="card-a">
        <rect x="47" y="136" width="22" height="28" rx="3" fill={CREAM} />
        <path d="M54 143l10 7-10 7z" fill={INK} />
      </g>
      <g className="card-b">
        <rect x="93" y="122" width="22" height="28" rx="3" fill="#d4d4d8" />
        <path d="M100 129l10 7-10 7z" fill={INK} />
      </g>
      <Hand x={40} y={132} role="Ranking" />
      <Hand x={168} y={134} role="Ranking" />
    </g>
  );
}

/** Headphones, scissors and the film strip on the cutting desk. */
function Desk() {
  return (
    <g>
      <path d="M58 92q0-52 46-52t46 52" fill="none" stroke={METAL} strokeWidth="9" />
      <rect x="50" y="80" width="16" height="32" rx="7" fill={METAL} />
      <rect x="142" y="80" width="16" height="32" rx="7" fill={METAL} />
      <g className="notes" fill={CREAM} fontSize="20">
        <text x="30" y="70">♪</text>
        <text x="168" y="62">♫</text>
      </g>
      <rect x="10" y="164" width="190" height="10" rx="3" fill={METAL} />
      <path d="M24 174v20M186 174v20" stroke={METAL} strokeWidth="7" />
      <clipPath id="film">
        <rect x="14" y="144" width="182" height="20" />
      </clipPath>
      <g clipPath="url(#film)">
        <g className="strip">
          {Array.from({ length: 10 }, (_, i) => (
            <g key={i}>
              <rect x={i * 24 - 10} y="144" width="24" height="20" fill={INK} stroke={METAL} />
              <rect x={i * 24 - 6} y="149" width="16" height="10" fill={["var(--poster-1)", "var(--poster-2)", "var(--accent-1)"][i % 3]} />
            </g>
          ))}
        </g>
      </g>
      <g className="scissors" stroke={CREAM} strokeWidth="5" fill="none" strokeLinecap="round">
        <g className="blade-a">
          <path d="M140 146l44-22" />
          <circle cx="191" cy="121" r="8" />
        </g>
        <g className="blade-b">
          <path d="M140 122l44 22" />
          <circle cx="191" cy="147" r="8" />
        </g>
      </g>
      <Hand x={46} y={158} role="Editor" />
      <Hand x={202} y={134} role="Editor" />
    </g>
  );
}

const TOOLS: Record<Role, () => React.JSX.Element> = { Quality: Camera, Safety: Shield, Criteria: Clipboard, Ranking: Podium, Editor: Desk };

export function Character({ role, state }: { role: Role; state: AgentState }) {
  const Tool = TOOLS[role];
  return (
    <svg viewBox="0 0 210 200" className={`character st-${state} role-${role}`} role="img" aria-label={`${role}: ${state}`}>
      <defs>
        <radialGradient id={`ball-${role}`} cx="35%" cy="28%" r="78%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="0.42" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.45" />
        </radialGradient>
      </defs>
      <ellipse className="shadow" cx="104" cy="192" rx="52" ry="6" fill="#000" opacity="0.5" />
      <g className="body">
        <circle cx="104" cy="96" r="58" fill={COLOR[role]} />
        <circle cx="104" cy="96" r="58" fill={`url(#ball-${role})`} />
        <Face state={state} />
        <Tool />
      </g>
      {state === "idle" && (
        <g className="zzz" fill="#8f8f99" fontWeight="800">
          <text x="156" y="60" fontSize="14">z</text>
          <text x="168" y="42" fontSize="19">z</text>
          <text x="184" y="22" fontSize="24">Z</text>
        </g>
      )}
      {state === "done" && (
        <g className="confetti">
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x="101" y="60" width="6" height="10" rx="1" fill={["var(--poster-1)", "var(--poster-2)", "#d4d4d8", "#a3a3a8", "#f2f2f2"][i % 5]} style={{ "--a": `${i * 36}deg` } as React.CSSProperties} />
          ))}
        </g>
      )}
      {state === "error" && <path className="sweat" d="M160 56q12 18 0 24-12-6 0-24z" fill="#e4e4e7" />}
    </svg>
  );
}
