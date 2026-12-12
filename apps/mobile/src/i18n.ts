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
    continue: "Intră în aplicație",
    busy: "Un moment…",
    noAttendees: "Nu ne putem conecta. Încearcă din nou.",
  },
  feed: {
    title: "Feed",
    emptyTitle: "Încă nu e niciun clip",
    toQuests: "Vezi provocările",
    play: "Pornește clipul",
    pause: "Oprește clipul",
  },
  quests: {
    title: "Provocări",
    empty: "Nu e nicio provocare acum. Revino mai târziu.",
    count: (n: number) => roCount(n, "provocare", "provocări"),
    seconds: "30 s",
    duration: "30 de secunde",
    open: "Deschide provocarea",
    film: "Filmează",
  },
  camera: {
    permissionTitle: "Ai nevoie de cameră și microfon",
    allow: "Permite accesul",
    close: "Închide camera",
    torchOn: "Pornește blițul",
    torchOff: "Oprește blițul",
    flip: "Întoarce camera",
    record: "Începe filmarea",
    stop: "Oprește filmarea",
    minimum: "Minimum 3 secunde",
  },
  send: {
    retake: "Filmează din nou",
    send: "Trimite clipul",
    uploading: "Se trimite clipul",
    confirmTitle: "Trimiți acest clip?",
    confirmYes: "Da, trimite",
    confirmNo: "Mai verific",
    sent: "Trimis!",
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
    continue: "Enter the app",
    busy: "One moment…",
    noAttendees: "There are no attendees on the server.",
  },
  feed: {
    title: "Feed",
    emptyTitle: "No videos yet",
    toQuests: "See quests",
    play: "Play video",
    pause: "Pause video",
  },
  quests: {
    title: "Quests",
    empty: "No quests right now. Check back later.",
    count: (n: number) => (n === 1 ? "1 quest" : `${n} quests`),
    seconds: "30 s",
    duration: "30 seconds",
    open: "Open quest",
    film: "Film",
  },
  camera: {
    permissionTitle: "Camera and microphone needed",
    allow: "Allow access",
    close: "Close camera",
    torchOn: "Turn flash on",
    torchOff: "Turn flash off",
    flip: "Flip camera",
    record: "Start recording",
    stop: "Stop recording",
    minimum: "At least 3 seconds",
  },
  send: {
    retake: "Film again",
    send: "Send clip",
    uploading: "Sending your clip",
    confirmTitle: "Send this clip?",
    confirmYes: "Yes, send",
    confirmNo: "Check again",
    sent: "Sent!",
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

type QuestText = { description: string; visible?: string | null; said?: string | null };

const clean = (x: string) => x.trim().replace(/[.!]+$/, "");

/** The one prompt an attendee sees: what to film (and say), from the quest fields. */
export function questPrompt(q: QuestText): string {
  const parts: string[] = [];
  if (q.visible?.trim()) parts.push(LANG === "ro" ? `Filmează ${clean(q.visible)}.` : `Film ${clean(q.visible)}.`);
  if (q.said?.trim()) parts.push(LANG === "ro" ? `Spune „${clean(q.said)}”.` : `Say "${clean(q.said)}".`);
  return parts.length ? parts.join(" ") : q.description;
}

/** Reject reason from the pipeline ("quality: ...", "safety: ...") in the app language. */
export function rejectText(reason?: string | null): string {
  const r = (reason ?? "").toLowerCase();
  if (r.startsWith("quality")) return t.profile.reasons.quality;
  if (r.startsWith("safety")) return t.profile.reasons.safety;
  if (r.includes("error")) return t.profile.reasons.processing;
  return reason?.trim() || t.profile.rejectedFallback;
}
