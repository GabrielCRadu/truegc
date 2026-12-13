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
  saved: {
    title: "Clipuri pe telefon",
    empty: "Nu e niciun clip păstrat pe telefon.",
    pick: "La ce provocare îl trimiți?",
    size: (mb: number) => `${mb} MB`,
  },
  tabs: { feed: "Feed", quests: "Provocări", profile: "Profil" },
  common: { offline: "Fără conexiune. Datele pot fi vechi.", retry: "Încearcă din nou", cancel: "Anulează", close: "Închide", network: "Nu ne putem conecta. Verifică internetul și încearcă din nou." },
  welcome: {
    continue: "Intră în aplicație",
    busy: "Un moment…",
    name: "Numele tău",
    email: "Email",
    sendCode: "Trimite-mi codul",
    codeTitle: "Scrie codul din email",
    code: "Cod",
    resend: "Trimite alt cod",
    changeEmail: "Schimbă emailul",
    badName: "Scrie numele tău.",
    badEmail: "Scrie un email valid.",
    badCode: "Cod greșit sau expirat.",
    tooMany: "Prea multe coduri. Așteaptă un minut.",
    mailFailed: "Nu am putut trimite codul. Încearcă din nou.",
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
    progress: (sent: number, all: number) => `${sent} din ${all} trimise`,
    done: "Trimisă",
    duration: "30 de secunde",
    joinFilm: "Mă înscriu și filmez",
    placesShort: (n: number): string => (n === 1 ? "loc liber" : "locuri libere"),
    placeOnSend: "Locul se ocupă când trimiți clipul.",
    alreadySent: "Ai trimis deja un clip",
    closed: "Închisă",
    full: "Locuri ocupate",
    until: (day: string, time: string) => `până ${day}, ${time}`,
    left: (h: number, m: number) => `mai sunt ${h} h ${m} min`,
    leftClock: (clock: string) => `mai sunt ${clock}`,
    places: (left: number) =>
      left === 0 ? "nu mai sunt locuri disponibile" : left === 1 ? "a mai rămas un loc disponibil" : `au mai rămas ${roCount(left, "loc disponibil", "locuri disponibile")}`,
    weekdays: ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"],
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
    failed: "Filmarea nu a reușit. Încearcă din nou.",
    openSettings: "Deschide setările",
    upright: "Ține telefonul vertical",
    minimum: "Minimum 3 secunde",
  },
  send: {
    retake: "Filmează din nou",
    send: "Trimite clipul",
    uploading: "Se trimite clipul",
    confirmTitle: "Trimiți acest clip?",
    confirmYes: "Da, trimite",
    confirmNo: "Nu încă",
    discardTitle: "Ștergi clipul?",
    discard: "Șterge",
    keep: "Păstrează",
    sent: "Trimis!",
    seeProfile: "Vezi în profil",
    moreQuests: "Altă provocare",
    cancelled: "Trimiterea a fost anulată.",
    failed: "Clipul nu s-a trimis. Verifică internetul și încearcă din nou.",
    full: "S-au ocupat toate locurile.",
    closed: "Provocarea s-a închis.",
    already: "Ai deja un loc la provocarea asta.",
  },
  profile: {
    sent: "Trimise",
    sentCount: (n: number) => roCount(n, "clip trimis", "clipuri trimise"),
    inFeed: "În feed",
    rejected: "Respinse",
    terms: "Termeni",
    watch: "Vezi clipul",
    clips: "Clipurile tale",
    empty: "Nu ai trimis încă niciun clip.",
    toQuests: "Alege o provocare",
    state: { checking: "Se verifică", accepted: "Acceptat", inFeed: "În feed", rejected: "Respins" },
    reasons: {
      quality: "Clipul nu are calitatea necesară. Filmează din nou.",
      dark: "Clipul e prea întunecat. Filmează la mai multă lumină.",
      blurry: "Clipul e neclar. Șterge lentila și ține telefonul nemișcat.",
      shaky: "Filmarea tremură prea tare. Ține telefonul cu ambele mâini.",
      short: "Clipul e prea scurt.",
      long: "Clipul e prea lung.",
      unusable: "Clipul nu îndeplinește provocarea.",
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
  saved: {
    title: "Clips on this phone",
    empty: "No clips are kept on this phone.",
    pick: "Which quest is it for?",
    size: (mb: number) => `${mb} MB`,
  },
  tabs: { feed: "Feed", quests: "Quests", profile: "Profile" },
  common: { offline: "No connection. This may be out of date.", retry: "Try again", cancel: "Cancel", close: "Close", network: "Cannot connect. Check your connection and try again." },
  welcome: {
    continue: "Enter the app",
    busy: "One moment…",
    name: "Your name",
    email: "Email",
    sendCode: "Send me the code",
    codeTitle: "Type the code from the email",
    code: "Code",
    resend: "Send a new code",
    changeEmail: "Change email",
    badName: "Type your name.",
    badEmail: "Type a valid email.",
    badCode: "Wrong or expired code.",
    tooMany: "Too many codes. Wait a minute.",
    mailFailed: "The code could not be sent. Try again.",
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
    progress: (sent: number, all: number) => `${sent} of ${all} sent`,
    done: "Sent",
    duration: "30 seconds",
    joinFilm: "Sign me up and film",
    placesShort: (n: number) => (n === 1 ? "place left" : "places left"),
    placeOnSend: "The place is taken when you send the clip.",
    alreadySent: "You already sent a clip",
    closed: "Closed",
    full: "No places left",
    until: (day: string, time: string) => `until ${day}, ${time}`,
    left: (h: number, m: number) => `${h} h ${m} min left`,
    leftClock: (clock: string) => `${clock} left`,
    places: (left: number) => (left === 0 ? "no places left" : left === 1 ? "1 place left" : `${left} places left`),
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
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
    failed: "Recording failed. Try again.",
    openSettings: "Open settings",
    minimum: "At least 3 seconds",
    upright: "Hold the phone upright",
  },
  send: {
    retake: "Film again",
    send: "Send clip",
    uploading: "Sending your clip",
    confirmTitle: "Send this clip?",
    confirmYes: "Yes, send",
    confirmNo: "Not yet",
    discardTitle: "Delete this clip?",
    discard: "Delete",
    keep: "Keep it",
    sent: "Sent!",
    seeProfile: "See in profile",
    moreQuests: "Another quest",
    cancelled: "Sending was cancelled.",
    failed: "The clip was not sent. Check your connection and try again.",
    full: "All places are taken.",
    closed: "This quest is closed.",
    already: "You already have a place in this quest.",
  },
  profile: {
    sent: "Sent",
    sentCount: (n: number) => (n === 1 ? "1 clip sent" : `${n} clips sent`),
    inFeed: "In feed",
    rejected: "Rejected",
    terms: "Terms",
    watch: "Watch clip",
    clips: "Your clips",
    empty: "You have not sent any clips yet.",
    toQuests: "Pick a quest",
    state: { checking: "Checking", accepted: "Accepted", inFeed: "In feed", rejected: "Rejected" },
    reasons: {
      quality: "The clip is not good enough. Film it again.",
      dark: "The clip is too dark. Film with more light.",
      blurry: "The clip is blurry. Wipe the lens and hold still.",
      shaky: "The video is too shaky. Hold the phone with both hands.",
      short: "The clip is too short.",
      long: "The clip is too long.",
      unusable: "The clip does not do the quest.",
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
  const unusable = /^not usable:\s*(.*)$/is.exec(reason ?? "");
  if (unusable) {
    const why = unusable[1]!.trim();
    const shown = why && !/^(does not do the quest|not safe for the brand)$/i.test(why) ? ` ${why}` : "";
    return `${t.profile.reasons.unusable}${shown}`;
  }
  const r = (reason ?? "").toLowerCase();
  if (r.startsWith("quality")) {
    const kind = (["dark", "blurry", "shaky", "short", "long"] as const).find((k) => r.includes(`too ${k}`));
    return t.profile.reasons[kind ?? "quality"];
  }
  if (r.startsWith("safety")) return t.profile.reasons.safety;
  if (r.includes("error")) return t.profile.reasons.processing;
  // Never show an unknown (English) reason as it came.
  return t.profile.rejectedFallback;
}
