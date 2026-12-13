# Edit and delete a published quest (Dev B -> Dev A)

The organiser wants to change or delete a quest after it is published, from the
quest window on the campaign page. Today the API refuses both:
`PATCH` and `DELETE /quests/:id` return 409 "only draft quests can be changed"
(`draftQuestOr409` in `apps/api/src/campaign-routes.ts`). The web app can only
show the brief as read-only for a published quest.

## Ask

Allow, for a published quest:

- `PATCH /quests/:id`: title, visible, said, avoid, reference video, spots,
  closing time. Say whether clips already scored are kept as they are (the
  criteria were generated from the old text) or re-checked.
- `DELETE /quests/:id`: say what happens to the clips and scores sent to it
  (deleted with it, or the delete is refused while clips exist).

Both are your call; tell me the rules (and the error text for a refused
delete) and I will switch the quest window to edit and delete for published
quests and show a confirmation before a delete.
