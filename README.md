# Fern

A private vocabulary garden for collecting words and revising them every day.

## Run locally

1. Install Node.js 20.19 or newer in the 20.x line, or Node.js 22.12 or newer,
   then run `npm install`.
2. Copy `.env.example` to `.env.local`.
3. Set a unique `OWNER_USERNAME`, `OWNER_PASSWORD`, and an `AUTH_SECRET` with at
   least 32 random characters. Keep `ASSISTANT_API_KEY` separate from the owner
   password. Generate secrets with `openssl rand -base64 32`.
4. Create a **public** Supabase Storage bucket, and set `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET` in `.env.local`
   and your deployment environment. Keep the service role key server-side.
   Anyone with an uploaded image's URL can view it.
5. Run `npm run db:generate` if the schema has changed, then run migrations
   using the instructions in [Database migration](#database-migration).
6. Run `npm run dev` and open <http://localhost:3000>.

The default database is a local SQLite-compatible libSQL file at
`data/vocab.db`. To use Turso, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`
to server-side credentials before running the migration. Do not commit
`.env.local`.

## Reviews

The dashboard shows the total number of due words. Review rounds contain up to
10 cards; start another round to review the remainder. If a card has already
been reviewed in another tab, reload the deck instead of submitting it again.
After revealing a card, **Got it** saves the review and schedules its next
appearance. Revealed reviews use the same compact word layout as the slideshow
and word details.

The speaker toggle controls sound cues for slideshow turns, revealed cards,
saved words, practice answers, and session completion. Routine navigation
and answer selection are silent.

Word and review cards have a speaker button for replaying pronunciation.
Hover or focus it for pronunciation and source details; on touch devices, use
the adjacent information button.
Pronunciation also plays automatically when a review card or slideshow word
appears, and after an answer in either practice mode. Use the pronunciation
settings (gear icon) to disable automatic playback; this is stored in the
current browser and does not affect the sound-cue toggle or the Listen button.
Browsers may block autoplay until you interact; use Listen if playback is blocked.

Fern looks up words using the free Dictionary API from your browser, sending the
word to that service. Results are cached for the current page session. Fern
prefers US, UK, then Australian recordings when their URLs identify the accent,
then tries other recordings. If recordings are unavailable or fail, Fern uses
the device's speech voice if supported; this may sound different from a
recording. Audio and phonetic source and license links are shown when supplied
by the dictionary.

## Practice

`/practice` runs short rounds of up to 10 questions built from your saved words:
meaning, word match, synonym, antonym, sentence completion, spelling with letter
tiles, and picture choice (when at least four words have HTTPS images with
captions). Practice is owner-only and separate from reviews: it does not change
review schedules, streaks or the daily practice timer. These rounds are unlimited.

The dashboard's **Start practice** opens a separate five-minute daily session.
The timer runs while that page is visible and focused, pauses when you leave,
and can be resumed on the same local day. A short heartbeat limits time counted
after a lost connection to at most 10 seconds; reconnect to continue. Words
added within the last 30 days are favored, with older and previously missed
words mixed in. Incorrect answers return later in the session when possible and
are prioritized in future sessions until answered correctly. Practice answers
do not change the review schedule or streak.

Run `npm run db:migrate` against each database (including Turso) before
deploying. Daily practice uses `drizzle/0004_nosy_angel.sql`; it does not migrate
progress from the old standalone timer. The owner-session routes live under
`/api/practice/` and `/api/daily-practice`; the assistant API key cannot access
them.

## GRE Practice (SE and TC)

Open **GRE Practice** (`/gre`) to play agent-uploaded questions:

- **Sentence Equivalence:** one blank, six choices, select exactly two that
  produce equivalent meanings.
- **Text Completion:** one to three blanks; five choices for one blank, or
  three choices per blank for multi-blank questions. Select one per blank.
- Scoring is all-or-nothing. The first submitted answer is saved; answers and
  explanations appear after submission and remain available when reopening a
  solved question. Unanswered questions appear first in the bank. These drills
  are untimed and do not alter vocabulary reviews, streaks or the daily timer.

### Uploading questions through the AI agent

Have the agent read `GET /api/agent` (JSON or Markdown). Its GRE section includes
schemas, cross-field validation rules, and complete SE and TC examples.

- `POST /api/agent/gre/questions` accepts `{ "questions": [...] }` (1–50 entries).
- `GET /api/agent/gre/questions?type=se&limit=20&offset=0` lists saved questions,
  including solutions, for the authenticated agent. `type` is optional (`se` or
  `tc`), `limit` is 1–100, and `offset` is non-negative.
- Both require `Authorization: Bearer <ASSISTANT_API_KEY>`. Uploads share the
  60/hour import bucket; reads share the 180/hour agent-read bucket.

Example SE upload body (original practice material):

```json
{
  "questions": [{
    "type": "se",
    "passage": "Unlike the confusing first draft, the revised instructions were {{1}}, allowing every participant to follow them.",
    "options": [[
      { "id": "A", "text": "lucid" },
      { "id": "B", "text": "opaque" },
      { "id": "C", "text": "irrelevant" },
      { "id": "D", "text": "clear" },
      { "id": "E", "text": "incomplete" },
      { "id": "F", "text": "cryptic" }
    ]],
    "correct_answers": [["A", "D"]],
    "explanation": "The contrast with confusing and the successful participants require clarity. Lucid and clear produce equivalent sentences. Opaque and cryptic imply confusion; irrelevant and incomplete do not express clarity."
  }]
}
```

Save that body as `gre-questions.json`, then upload it:

```sh
curl "$BASE_URL/api/agent/gre/questions" \
  -H "Authorization: Bearer $ASSISTANT_API_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @gre-questions.json
```

For TC, use `"type": "tc"` and one options array and answer array per blank.
Put `{{1}}`, `{{2}}`, `{{3}}` in the passage exactly once each, in order, as
needed. Use distinct uppercase option IDs A–I across the question (A–C for
blank 1, D–F for blank 2, G–I for blank 3; A–E for a single blank). Example
two-blank answer key: `[["B"], ["F"]]`. SE has only `{{1}}` and two correct IDs
in its single answer array.

The 256 KiB body limit applies. Passage, option text and explanation limits are
4,000, 300 and 8,000 characters respectively. Explanation is required, plain
text, and should explain context clues and distractors. Entries are validated
independently: inspect each `results` item for `created`, `duplicate` or `invalid`.
Duplicates return the existing ID without overwriting answers or explanations;
they are detected using normalized type, passage and options regardless of
option order/IDs. Use original or appropriately licensed material, not copied
proprietary GRE questions. This is independent practice, not an official ETS test.

Owner-session endpoints (the bearer key alone cannot play):

- `GET /api/gre/questions` — same filters/pagination, never includes solutions.
- `GET /api/gre/questions/:id` — public question; saved feedback only if solved.
- `POST /api/gre/questions/:id/answers` — body `{ "answers": [["A", "D"]] }`
  for SE, or one ID per blank for TC. Requires owner login and a same-origin
  request. Returns saved feedback, explanation, and the next unanswered question
  ID of that type. Identical retries are safe; conflicting submissions return
  `409` without changing the saved answer.

### Database migration

Migration `drizzle/0003_gre_practice.sql` adds the GRE question bank and attempts.
Before deploying, run migrations against the intended database. The script does
not automatically load dotenv files. With the target URL/token exported:

```sh
npm run db:migrate
```

Or, to explicitly load your configured dotenv file (Node 20.19+ or 22.12+):

```sh
node --env-file=.env.local --import tsx src/db/migrate.ts
```

Use `--env-file=.env` instead if that is where your configuration lives. Exported
environment values take precedence. To use the database settings from `.env`
instead of inherited `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` values, run:

```sh
env -u TURSO_DATABASE_URL -u TURSO_AUTH_TOKEN \
  node --env-file=.env --import tsx src/db/migrate.ts
```

Confirm the file contains the intended database URL and token before running:
without a URL, the script defaults to the local database. Back up the target
database first; no remote database migration is performed automatically.

## Assistant agent API

### Onboarding an AI agent (one endpoint)

Give your AI agent just these two things:

1. **URL:** `https://<your-domain>/api/agent?format=markdown`
2. **Header:** `Authorization: Bearer <ASSISTANT_API_KEY>`

For example, tell it: *"Read `https://<your-domain>/api/agent?format=markdown` with
header `Authorization: Bearer <key>` and follow it to add words and GRE questions to
my Fern app."* That document is self-contained. It covers what the app does, a
step-by-step recipe for each task (words, images, GRE SE/TC), every endpoint, the
JSON Schemas, validation rules, limits, examples, ready-to-run curl commands
for your domain, and how to handle each HTTP status. Leave off `?format=markdown`
to get the same content as JSON.

All assistant endpoints require `Authorization: Bearer <ASSISTANT_API_KEY>`:

- `GET /api/agent` — Returns the API specification, JSON Schemas (Draft 2020-12),
  limits, and editorial instructions for the agent. Returns JSON by default; pass
  `?format=markdown` (or `Accept: text/markdown`) for a Markdown guide.
- `GET /api/agent/words` — Lists saved words in reverse chronological order with
  optional `?q=<search>`, `?tag=<tag>`, `?limit=<1-100>` (default `50`), and
  `?offset=<>=0>`.
- `GET /api/agent/words/:id_or_word` — Looks up a single word by UUID or
  normalized spelling (`trim`, Unicode NFKC, lowercase).
- `POST /api/agent/images` — Uploads one image as raw request bytes with
  `Content-Type: image/jpeg`, `image/png`, or `image/webp`. Returns
  `{ "image_url": "https://..." }`; use this URL in the word import below.
- `POST /api/agent/words` (alias: `POST /api/words`) — Batch-uploads 1 to 50
  vocabulary entries in a `{ "words": [...] }` JSON body.

For example, upload a PNG with
`curl -X POST "$BASE_URL/api/agent/images" -H "Authorization: Bearer $ASSISTANT_API_KEY" -H "Content-Type: image/png" --data-binary @image.png`.
Image uploads are limited to 4 MiB and share the 60-per-hour import rate limit
with word uploads. Upload only images you have permission to publish. Uploaded
files are not automatically deleted if a word fails to save or its image is
replaced or removed; remove unwanted files in the Supabase dashboard.

Each word also supports an optional `tag` field constrained to: `noun`, `verb`,
`adjective`, `adverb`, `pronoun`, `preposition`, `conjunction`, `interjection`,
`idiom`, or `phrase` (or `null` / omitted).

The batch limit is 50 entries; the request body limit is 256 KiB. Required
strings are limited to 200 characters for `word` and 2,000 for `meaning`,
`example`, and `in_a_sentence`; list items are limited to 100 characters (50
items per list). Captions are limited to 500 characters and image URLs to 2,048
characters. Image links must be absolute HTTPS URLs without embedded
credentials. Imports are independently validated and report `created`,
`duplicate`, or `invalid` per entry. Rate limits are enforced in the database:
60 import requests per hour and 180 read requests per hour per key.

The `example` and `in_a_sentence` fields are separate and must both be sent.
The import endpoint never fabricates or replaces either field. The owner
password is for browser sign-in only; it is not the import API key.

## Checks

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

See [IMPLEMENTATION.md](./IMPLEMENTATION.md) for the application design,
behavior, and deployment checklist.
