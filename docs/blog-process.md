# GiftPicker blog: how a post gets written and reviewed

Every new guide goes through these steps before Dalia reviews it. Nothing goes live without her OK, and deploys only happen from main (rebase, push, `scripts/deploy.sh`).

1. **Draft** in `src/data/posts.ts`. Every gift is a live catalog gift shown as a card, every gift line says who it's for, and no section shows a single gift.
2. **Title from real searches.** The H1 and the metaTitle use the phrasing people actually type (Google autocomplete and Search Console queries), with the main query at the front and "GiftPicker" in the metaTitle. Title tag 60 characters or fewer, description 155 or fewer.
3. **Shopper critics.** One reader-persona critic per post, reading as someone actually shopping for that person.
4. **Voice critic.** Checks the house voice against Presently's posts and the benchmark posts (the men's and love-language guides): no em-dashes, Oxford comma, no AI cadence.
5. **Archive reviewer** (standing, added 12/3/26). See below.
6. **Fix, then a second proofread** of the revised text.
7. **Assets.** Opening photo (Dalia picks), share image (`scripts/make-share-images.mjs`), and an llms.txt line.
8. `npm test`, then show Dalia.

Posts adapted from Presently also get `tools/overlap.py` (in gift-picker-batches) against their Presently source: shared 5-word runs should be near zero.

## The archive reviewer

Dalia's rule: new posts should overlap as little as possible with what the blog already says. The archive reviewer zooms out to the whole GiftPicker blog, every post in `posts.ts`, and judges each new draft against it.

Start from the numbers:

```
python3 ~/Sites/gift-picker-batches/tools/archive_overlap.py src/data/posts.ts <draft-slug> [<draft-slug> ...]
```

It lists each draft gift that already appears in other posts, the closest section heading elsewhere, and any 6+ word runs shared with another post.

Then read the archive and report, ranked by how much a returning reader would notice:

- **Gift reuse.** A gift already featured in two or more posts gets swapped unless it is clearly the best fit; a gift used once gets swapped when the draft pitches it the same way. Every swap names a live, unused catalog gift that fits the same person and budget.
- **Angles.** A section, framing, or title that repeats another post's idea (for example "a night off cooking" when the Mom and Dad guide already has it).
- **Advice.** Tips lists and budget notes that repeat what another post already says. Link to that post instead of repeating it.
- **Wording.** Gift pitches copied from the catalog description or from another post, and repeated intro, section-intro, or closing patterns.
- **Links.** Places where a draft should point to an archive post rather than cover the same ground.

Fixes go into the drafts only. Approved, live posts stay as they are, apart from adding one or two gifts or fixing facts.
