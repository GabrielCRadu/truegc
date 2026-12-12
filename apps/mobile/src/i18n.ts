// App text. Romanian is the default; English kept as a second language.
// User-facing copy may use diacritics (it is content, not code).
type Lang = "ro" | "en";
export const LANG: Lang = "ro";

const ro = {
  tabs: { feed: "Feed", quests: "Provocări", profile: "Profil" },
  common: { retry: "Reîncearcă", cancel: "Anulează", close: "Închide", join: "Intră" },
  welcome: {
    poster: "Filmează\nfestivalul.",
    agree: "Sunt de acord ca clipurile mele, inclusiv imaginea și vocea mea, să fie folosite ca material de marketing",
    continue: "Continuă",
    busy: "Un moment",
    noAttendees: "Niciun participant pe server",
  },
  terms: {
    title: "Clipurile tale, imaginea ta",
    points: [
      "Clipurile trimise pot fi folosite de festival, artiști și sponsori ca material de marketing: editate, montate cu alte clipuri și publicate online, în reclame și pe ecrane.",
      "Asta include imaginea și vocea ta, și pe oricine apare în clipul tău.",
      "Filmează doar oameni care sunt de acord să fie filmați. Nu filma copii fără acordul părinților.",
      "Nu ești plătit pentru clipurile folosite. Clipurile pot fi scoase sau respinse oricând.",
      "Ne poți cere să nu mai folosim un clip trimis de tine.",
    ],
  },
  settings: { title: "Setări", theme: "Temă" },
  feed: { title: "Feed", emptyTitle: "Încă nimic aici", emptyKicker: "Cele mai bune clipuri de la festival apar aici după ce organizatorii le aleg." },
  quests: {
    title: "Provocări",
    empty: "Nicio provocare încă",
    count: (n: number) => (n === 1 ? "1 provocare" : `${n} provocări`),
    duration: "30 de secunde",
  },
  camera: { permission: "Cameră și microfon", allow: "Permite", say: "Spune", close: "Închide camera", torchOn: "Pornește lanterna", torchOff: "Oprește lanterna", flip: "Schimbă camera", record: "Începe filmarea", stop: "Oprește filmarea" },
  send: {
    retake: "Refă",
    send: "Trimite",
    uploading: "Se încarcă",
    sent: "Trimis.",
    checking: "Verificăm clipul tău",
    seeProfile: "Vezi profilul",
    moreQuests: "Alte provocări",
    cancelled: "Anulat",
  },
  profile: {
    empty: "Niciun clip încă. Alege o provocare și filmează primul clip.",
    toQuests: "Vezi provocările",
    back: "Înapoi",
    play: "Redă",
    pause: "Pauză",
    state: { checking: "Se verifică", inFeed: "În feed", rejected: "Respins" },
    rejectedTitle: "Respins",
    rejectedFallback: "Clipul nu a putut fi folosit.",
    filmAgain: "Filmează din nou",
  },
};

type Strings = typeof ro;

const en: Strings = {
  tabs: { feed: "Feed", quests: "Quests", profile: "Profile" },
  common: { retry: "Retry", cancel: "Cancel", close: "Close", join: "Join" },
  welcome: {
    poster: "Film the\nfestival.",
    agree: "I agree that my clips, including my image and voice, can be used as marketing material",
    continue: "Continue",
    busy: "One moment",
    noAttendees: "No attendees on the server",
  },
  terms: {
    title: "Your clips, your image",
    points: [
      "Clips you send can be used by the festival, its artists and sponsors as marketing material: edited, cut together with other clips, and published online, in ads and on screens.",
      "This includes your image and your voice, and anyone else who appears in your clip.",
      "Only film people who are fine with being filmed. Do not film children without their parents' consent.",
      "You are not paid for clips that are used. Clips can be removed or rejected at any time.",
      "You can ask us to stop using a clip you sent.",
    ],
  },
  settings: { title: "Settings", theme: "Theme" },
  feed: { title: "Feed", emptyTitle: "Nothing here yet", emptyKicker: "The best festival clips show up here once the organisers pick them." },
  quests: {
    title: "Quests",
    empty: "No quests yet",
    count: (n: number) => (n === 1 ? "1 quest" : `${n} quests`),
    duration: "30 seconds",
  },
  camera: { permission: "Camera and microphone", allow: "Allow", say: "Say", close: "Close camera", torchOn: "Turn torch on", torchOff: "Turn torch off", flip: "Switch camera", record: "Start recording", stop: "Stop recording" },
  send: {
    retake: "Retake",
    send: "Send",
    uploading: "Uploading",
    sent: "Sent.",
    checking: "We are checking your clip",
    seeProfile: "See profile",
    moreQuests: "More quests",
    cancelled: "Cancelled",
  },
  profile: {
    empty: "No clips yet. Pick a quest and film your first clip.",
    toQuests: "See quests",
    back: "Back",
    play: "Play",
    pause: "Pause",
    state: { checking: "Checking", inFeed: "In feed", rejected: "Rejected" },
    rejectedTitle: "Rejected",
    rejectedFallback: "This clip could not be used.",
    filmAgain: "Film again",
  },
};

export const t: Strings = LANG === "ro" ? ro : en;

type QuestText = {
  description: string;
  visible?: string | null;
  said?: string | null;
  vibe?: string | null;
  avoid?: string | null;
};

const sentence = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).trim().replace(/[.!?]+$/, "") + ".";

/** Quest description in the app language, built from the quest fields. */
export function describeQuest(q: QuestText): string {
  const w = LANG === "ro"
    ? { show: "Arată", say: "Spune", vibe: "Atmosfera:", avoid: "Fără" }
    : { show: "Show", say: "Say", vibe: "Vibe:", avoid: "No" };
  const parts = [
    q.visible?.trim() && sentence(`${w.show} ${q.visible.trim()}`),
    q.said?.trim() && `${w.say} "${q.said.trim()}".`,
    q.vibe?.trim() && sentence(`${w.vibe} ${q.vibe.trim()}`),
    q.avoid?.trim() && sentence(`${w.avoid} ${q.avoid.trim()}`),
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : q.description;
}
