# Organiser profile: contact details need a home (Dev B -> Dev A)

The web app's Brand Assets screen is now the organiser's profile (`#/profile`,
opened from the name in the header). It has two parts:

- Contact: name, email, phone, company, website.
- Brand: either one brand manual (PDF) or logo, colours, font, songs and
  sounds one by one.

## What works today

- Brand pieces use the existing `/brand-kit` endpoints, nothing new.
- The brand manual is saved as a brand-kit asset with `kind: "reference"`
  (`POST /uploads` -> PUT file -> `POST /brand-kit/assets`). If you want a
  dedicated kind or field for it, say so and the web app will follow.

## What is missing

Contact details have no storage. `User` has only `id`, `role`, `name`, so the
web app keeps the five fields in the browser (`localStorage`, key
`truegc.contact`) and the page says "Kept on this device for now". They are lost
on another computer and nobody else can read them.

## Ask

An optional contact block on the organiser, saved and returned by the API.
Suggested shape (additive, optional, in `packages/contracts`):

```
contact: { name, email, phone, company, website }   // all strings, all optional
```

Either as fields on `User` with `PATCH /users/:id`, or inside `BrandKit`
(`PUT /brand-kit` already exists and takes partials). The second needs one
migration and no new endpoint. Tell me which one and I will switch the profile
page over and drop the `localStorage` copy.
