-- Image-use terms shown by the attendee app. A new text gets a new version
-- (new rows); attendees are then asked again. Safe to re-run.

create table if not exists public.terms (
  version text not null,
  lang text not null,
  title text not null,
  agree text not null,
  points jsonb not null,
  published_at timestamptz not null default now(),
  primary key (version, lang)
);

alter table public.terms enable row level security;

insert into public.terms (version, lang, title, agree, points) values
(
  '2026-12-12',
  'ro',
  'Clipurile tale, imaginea ta',
  'Sunt de acord ca filmările mele, inclusiv imaginea și vocea mea, să fie folosite ca material de marketing.',
  '["Festivalul, artiștii și sponsorii pot folosi clipurile trimise ca material de marketing: editate, montate cu alte clipuri și publicate online, în reclame și pe ecrane.",
    "Asta include imaginea și vocea ta, precum și a oricui apare în clip.",
    "Filmează doar oameni care sunt de acord. Nu filma copii fără acordul părinților.",
    "Nu primești bani pentru clipurile folosite. Un clip poate fi respins sau scos oricând.",
    "Ne poți cere oricând să nu mai folosim un clip trimis de tine."]'::jsonb
),
(
  '2026-12-12',
  'en',
  'Your clips, your image',
  'I agree that my clips, including my image and voice, can be used as marketing material.',
  '["The festival, its artists and sponsors can use the clips you send as marketing material: edited, cut together with other clips, and published online, in ads and on screens.",
    "This includes your image and voice, and those of anyone in the clip.",
    "Only film people who agree. Do not film children without their parents'' consent.",
    "You are not paid for clips that are used. A clip can be rejected or removed at any time.",
    "You can ask us at any time to stop using a clip you sent."]'::jsonb
)
on conflict (version, lang) do nothing;
