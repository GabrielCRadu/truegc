// App text. Romanian is the default; English kept as a second language.
// User-facing copy may use diacritics (it is content, not code).
type Lang = "ro" | "en";
export const LANG: Lang = "ro";

/** Romanian plural: 1 provocare, 5 provocări, 20 de provocări. */
function roCount(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const r = n % 100;
  return (r === 0 && n > 0) || r >= 20 ? `${n} de ${many}` : `${n} ${many}`;
}

const ro = {
  tabs: { feed: "Feed", quests: "Provocări", profile: "Profil" },
  common: { retry: "Încearcă din nou", cancel: "Anulează", close: "Închide", network: "Nu ne putem conecta. Verifică internetul și încearcă din nou." },
  welcome: {
    steps: ["Alegi o provocare", "Filmezi 30 de secunde", "Ajungi în clipul festivalului"],
    termsTitle: "Clipurile tale, imaginea ta",
    agree: "Sunt de acord ca filmările mele, inclusiv imaginea și vocea mea, să fie folosite ca material de marketing.",
    continue: "Intră în aplicație",
    busy: "Un moment…",
    noAttendees: "Nu ne putem conecta. Încearcă din nou.",
  },
  terms: {
    points: [
      "Festivalul, artiștii și sponsorii pot folosi clipurile trimise ca material de marketing: editate, montate cu alte clipuri și publicate online, în reclame și pe ecrane.",
      "Asta include imaginea și vocea ta, precum și a oricui apare în clip.",
      "Filmează doar oameni care sunt de acord. Nu filma copii fără acordul părinților.",
      "Nu primești bani pentru clipurile folosite. Un clip poate fi respins sau scos oricând.",
      "Ne poți cere oricând să nu mai folosim un clip trimis de tine.",
    ],
  },
  feed: {
    title: "Feed",
    sub: "Clipurile finale, montate din filmările voastre.",
    emptyTitle: "Încă nu e niciun clip",
    emptyBody: "Clipurile apar aici după ce organizatorii le montează din filmările trimise.",
    toQuests: "Vezi provocările",
    play: "Pornește clipul",
    pause: "Oprește clipul",
  },
  quests: {
    title: "Provocări",
    sub: "Alege o provocare, filmează 30 de secunde și trimite.",
    empty: "Nu e nicio provocare acum. Revino mai târziu.",
    count: (n: number) => roCount(n, "provocare", "provocări"),
    seconds: "30 s",
    duration: "30 de secunde",
    open: "Deschide provocarea",
    whatToDo: "Ce ai de făcut",
    next: "Ce urmează",
    flow: ["Filmezi", "Trimiți", "Verificăm"],
    film: "Filmează",
    step: { show: "Filmează", say: "Spune", vibe: "Vibe", avoid: "Evită" },
  },
  camera: {
    permissionTitle: "Ai nevoie de cameră și microfon",
    permissionBody: "Clipul se filmează cu sunet, așa că aplicația cere acces la ambele.",
    allow: "Permite accesul",
    close: "Închide camera",
    torchOn: "Pornește lanterna",
    torchOff: "Oprește lanterna",
    flip: "Întoarce camera",
    record: "Începe filmarea",
    stop: "Oprește filmarea",
    minimum: "Minimum 3 secunde",
  },
  send: {
    retake: "Filmează din nou",
    send: "Trimite clipul",
    uploading: "Se trimite clipul",
    sent: "Trimis!",
    sentBody: "Îl verificăm acum. Starea apare în profilul tău.",
    seeProfile: "Vezi în profil",
    moreQuests: "Altă provocare",
    cancelled: "Trimiterea a fost anulată.",
    failed: "Clipul nu s-a trimis. Verifică internetul și încearcă din nou.",
  },
  profile: {
    sent: "trimise",
    sentCount: (n: number) => roCount(n, "clip trimis", "clipuri trimise"),
    inFeed: "în feed",
    rejected: "respinse",
    clips: "Clipurile tale",
    empty: "Nu ai trimis încă niciun clip.",
    toQuests: "Alege o provocare",
    state: { checking: "Se verifică", accepted: "Acceptat", inFeed: "În feed", rejected: "Respins" },
    stateHint: { checking: "Durează cam un minut", accepted: "Poate intra în clipul final", inFeed: "E în clipul festivalului", rejected: "Atinge ca să vezi de ce" },
    reasons: {
      quality: "Clipul e prea întunecat, neclar sau prea scurt. Filmează din nou, cu mai multă lumină.",
      safety: "Clipul nu respectă regulile provocării.",
      processing: "N-am putut procesa clipul. Filmează din nou.",
    },
    rejectedTitle: "Clipul a fost respins",
    rejectedFallback: "Clipul nu a putut fi folosit.",
    filmAgain: "Filmează din nou",
  },
};

type Strings = typeof ro;

const en: Strings = {
  tabs: { feed: "Feed", quests: "Quests", profile: "Profile" },
  common: { retry: "Try again", cancel: "Cancel", close: "Close", network: "Cannot connect. Check your connection and try again." },
  welcome: {
    steps: ["Pick a quest", "Film 30 seconds", "Get into the festival video"],
    termsTitle: "Your clips, your image",
    agree: "I agree that my clips, including my image and voice, can be used as marketing material.",
    continue: "Enter the app",
    busy: "One moment…",
    noAttendees: "There are no attendees on the server.",
  },
  terms: {
    points: [
      "The festival, its artists and sponsors can use the clips you send as marketing material: edited, cut together with other clips, and published online, in ads and on screens.",
      "This includes your image and voice, and those of anyone in the clip.",
      "Only film people who agree. Do not film children without their parents' consent.",
      "You are not paid for clips that are used. A clip can be rejected or removed at any time.",
      "You can ask us at any time to stop using a clip you sent.",
    ],
  },
  feed: {
    title: "Feed",
    sub: "Final videos, cut from your clips.",
    emptyTitle: "No videos yet",
    emptyBody: "Videos show up here once the organisers cut them from the clips you send.",
    toQuests: "See quests",
    play: "Play video",
    pause: "Pause video",
  },
  quests: {
    title: "Quests",
    sub: "Pick a quest, film 30 seconds and send it.",
    empty: "No quests right now. Check back later.",
    count: (n: number) => (n === 1 ? "1 quest" : `${n} quests`),
    seconds: "30 s",
    duration: "30 seconds",
    open: "Open quest",
    whatToDo: "What to do",
    next: "What happens next",
    flow: ["You film", "You send", "We check"],
    film: "Film",
    step: { show: "Show", say: "Say", vibe: "Vibe", avoid: "Avoid" },
  },
  camera: {
    permissionTitle: "Camera and microphone needed",
    permissionBody: "Clips are filmed with sound, so the app asks for both.",
    allow: "Allow access",
    close: "Close camera",
    torchOn: "Turn torch on",
    torchOff: "Turn torch off",
    flip: "Flip camera",
    record: "Start recording",
    stop: "Stop recording",
    minimum: "At least 3 seconds",
  },
  send: {
    retake: "Film again",
    send: "Send clip",
    uploading: "Sending your clip",
    sent: "Sent!",
    sentBody: "We are checking it now. Its state shows in your profile.",
    seeProfile: "See in profile",
    moreQuests: "Another quest",
    cancelled: "Sending was cancelled.",
    failed: "The clip was not sent. Check your connection and try again.",
  },
  profile: {
    sent: "sent",
    sentCount: (n: number) => (n === 1 ? "1 clip sent" : `${n} clips sent`),
    inFeed: "in feed",
    rejected: "rejected",
    clips: "Your clips",
    empty: "You have not sent any clips yet.",
    toQuests: "Pick a quest",
    state: { checking: "Checking", accepted: "Accepted", inFeed: "In feed", rejected: "Rejected" },
    stateHint: { checking: "Takes about a minute", accepted: "Can make the final video", inFeed: "In the festival video", rejected: "Tap to see why" },
    reasons: {
      quality: "The clip is too dark, blurry or short. Film again with more light.",
      safety: "The clip does not follow the quest rules.",
      processing: "We could not process the clip. Film again.",
    },
    rejectedTitle: "Clip rejected",
    rejectedFallback: "This clip could not be used.",
    filmAgain: "Film again",
  },
};

export const t: Strings = LANG === "ro" ? ro : en;

export type QuestText = {
  description: string;
  visible?: string | null;
  said?: string | null;
  vibe?: string | null;
  avoid?: string | null;
};

export type StepKind = "show" | "say" | "vibe" | "avoid";
export type QuestStep = { kind: StepKind; label: string; text: string };

const clean = (x: string) => x.trim().replace(/[.!]+$/, "");
const quote = (x: string) => (LANG === "ro" ? `„${x}”` : `"${x}"`);

/** What a quest asks for, one line per field. Empty if the quest has only free text. */
export function questSteps(q: QuestText): QuestStep[] {
  const out: QuestStep[] = [];
  const add = (kind: StepKind, v?: string | null, wrap = (x: string) => x) => {
    if (v?.trim()) out.push({ kind, label: t.quests.step[kind], text: wrap(clean(v)) });
  };
  add("show", q.visible);
  add("say", q.said, quote);
  add("vibe", q.vibe);
  add("avoid", q.avoid);
  return out;
}

/** Plain summary, for screen readers. */
export function questSummary(q: QuestText): string {
  const steps = questSteps(q);
  if (!steps.length) return q.description;
  return steps.map((s) => `${s.label}: ${s.text}.`).join(" ");
}

/** Reject reason from the pipeline ("quality: ...", "safety: ...") in the app language. */
export function rejectText(reason?: string | null): string {
  const r = (reason ?? "").toLowerCase();
  if (r.startsWith("quality")) return t.profile.reasons.quality;
  if (r.startsWith("safety")) return t.profile.reasons.safety;
  if (r.includes("error")) return t.profile.reasons.processing;
  return reason?.trim() || t.profile.rejectedFallback;
}
