export type Option = {
  v: string;
  l: string;
  e?: string;
  hint?: string;
};

type QuestionBase = {
  id: keyof Answers;
  label: string;
  /** Label when the shopper is buying for themselves ("Treat myself"). */
  selfLabel?: string;
  helper: string;
};

export type ChoiceQuestion = QuestionBase & {
  type: "choice";
  autoAdvance: true;
  options: Option[];
};

export type MultiQuestion = QuestionBase & {
  type: "multi";
  max: number;
  bigTiles?: boolean;
  options: Option[];
};

export type SliderQuestion = QuestionBase & {
  type: "slider";
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  /** Starting position of the floor handle; dragging it down to `min` removes the floor. */
  defaultMin?: number;
  /** Starting range for occasions that run higher than the default, by occasion code. */
  occasionDefaults?: Record<string, { min: number; max: number }>;
};

export type Question = ChoiceQuestion | MultiQuestion | SliderQuestion;

export type Answers = {
  recipient?: string;
  age?: string;
  occasion?: string;
  /**
   * Free-text occasion typed by the user when they pick "Other" on the
   * occasion question. When set, `occasion === "other"` and the algorithm
   * skips all occasion-based scoring; the typed value is logged to the
   * Requests sheet (with a "NEW: " prefix) on quiz completion.
   */
  occasionOther?: string;
  interests?: string[];
  vibe?: string[];
  budget?: number;
  /** Optional budget floor (the slider's left handle). Unset means no floor. */
  budgetMin?: number;
  /** Optional refinement from the results page; never asked in the quiz. */
  gender?: Gender;
  /** Results-page option for shoppers in a hurry: only gifts with an Amazon link. */
  amazonOnly?: boolean;
};

export type Gender = "any" | "him" | "her";

export const GENDER_OPTIONS: { v: Gender; l: string }[] = [
  { v: "any", l: "Anyone" },
  { v: "him", l: "For him" },
  { v: "her", l: "For her" },
];

export const QUESTIONS: Question[] = [
  {
    id: "recipient",
    label: "Who's this for?",
    helper: "",
    type: "choice",
    autoAdvance: true,
    options: [
      { v: "partner",     l: "Partner",          e: "💞" },
      { v: "parent",      l: "Parent",           e: "🌿" },
      { v: "child",       l: "Child",            e: "🌱" },
      { v: "grandparent", l: "Grandparent",      e: "🌻" },
      { v: "sibling",     l: "Sibling",          e: "🎈" },
      { v: "friend",      l: "Friend",           e: "🫶" },
      { v: "coworker",    l: "Coworker",         e: "☕️" },
      { v: "mentor",      l: "Mentor/Teacher",   e: "📚" },
      { v: "self",        l: "Treat myself",     e: "✨" },
    ],
  },
  {
    id: "age",
    label: "How old are they?",
    selfLabel: "How old are you?",
    helper: "Helps us nail the vibe.",
    type: "choice",
    autoAdvance: true,
    options: [
      { v: "baby",   l: "Baby",        e: "👶", hint: "0–2" },
      { v: "kid",    l: "Little one",  e: "🧸", hint: "3–12" },
      { v: "teen",   l: "Teenager",    e: "🎧", hint: "13–17" },
      { v: "twenty", l: "Young adult", e: "🪩", hint: "18–25" },
      { v: "adult",  l: "Adult",       e: "🍷", hint: "late 20s–50s" },
      { v: "senior", l: "Senior",      e: "🌳", hint: "60+" },
    ],
  },
  {
    id: "occasion",
    label: "What's the occasion?",
    helper: "Last one before the fun stuff.",
    type: "choice",
    autoAdvance: true,
    options: [
      { v: "bday",       l: "Birthday",     e: "🎂" },
      { v: "anni",       l: "Anniversary",  e: "💍" },
      { v: "holi",       l: "Holiday season", e: "🎁" },
      { v: "wed",        l: "Wedding",      e: "💌" },
      { v: "jb",         l: "Just because", e: "☀️" },
      { v: "baby",       l: "New baby",     e: "🍼" },
      { v: "housewarm",  l: "Housewarming", e: "🏠" },
      { v: "appreciate", l: "Appreciation", e: "🌷" },
      { v: "thank",      l: "Thank you",    e: "🙏" },
      { v: "newjob",     l: "New job",      e: "💼" },
      // Sympathy shows only gifts hand-tagged for it and skips the vibe
      // question (see getActiveQuestions and scoreGift).
      { v: "sympathy",   l: "Sympathy",     e: "🕊️" },
      // Picking Other reveals a free-text input under the tiles (no
      // auto-advance). The typed value is stored as `occasionOther`,
      // bypasses occasion-based scoring, and gets logged to the
      // Requests sheet on quiz completion with a "NEW: " prefix.
      { v: "other",      l: "Other",        e: "✨" },
    ],
  },
  {
    id: "interests",
    label: "What are they into?",
    selfLabel: "What are you into?",
    helper: "Up to 3.",
    type: "multi",
    max: 3,
    options: [
      { v: "best",     l: "Best Sellers",          e: "🏆" },
      { v: "apparel",  l: "Apparel & Accessories", e: "👕" },
      { v: "books",    l: "Books & Reading",       e: "📖" },
      { v: "cooking",  l: "Cooking",               e: "🍳" },
      { v: "creative", l: "Creativity",            e: "🎨" },
      { v: "exp",      l: "Experiences",           e: "🎟️" },
      { v: "fitness",  l: "Fitness",               e: "💪" },
      { v: "food",     l: "Food & Drinks",         e: "🍷" },
      { v: "gaming",   l: "Gaming",                e: "🎮" },
      { v: "garden",   l: "Gardening & Plants",    e: "🌱" },
      { v: "wellness", l: "Health & Wellness",     e: "🌙" },
      { v: "home",     l: "Home & Decor",          e: "🛋️" },
      { v: "learn",    l: "Learning",              e: "📚" },
      { v: "music",    l: "Music",                 e: "🎧" },
      { v: "outdoors", l: "Nature & Outdoors",     e: "🏔" },
      { v: "organize", l: "Organization",          e: "📦" },
      { v: "personal", l: "Personalization",       e: "✏️" },
      { v: "pets",     l: "Pets",                  e: "🐾" },
      { v: "rest",     l: "Rest & Relaxation",     e: "🛁" },
      { v: "seasonal", l: "Seasonal Gifts",        e: "🍁" },
      { v: "selfcare", l: "Self-Care & Beauty",    e: "🧴" },
      { v: "sports",   l: "Sports",                e: "⚽" },
      { v: "sustain",  l: "Sustainability",        e: "♻️" },
      { v: "tech",     l: "Tech & Electronics",    e: "🛠" },
      { v: "toys",     l: "Toys & Games",          e: "🧸" },
      { v: "travel",   l: "Travel",                e: "✈️" },
    ],
  },
  {
    id: "vibe",
    label: "What's the vibe?",
    helper: "Up to 2.",
    type: "multi",
    max: 2,
    bigTiles: true,
    // Vibes mirror the sheet's Type column (Fun / Practical / Sentimental /
    // Luxurious). "Adventurous" was retired upstream and folded into Fun;
    // see VIBE_LABELS in gifts.ts for the back-compat fallback.
    options: [
      { v: "fun",         l: "Fun",         e: "🎉" },
      { v: "practical",   l: "Practical",   e: "🔧" },
      { v: "sentimental", l: "Sentimental", e: "💛" },
      { v: "luxurious",   l: "Luxurious",   e: "💎" },
    ],
  },
  {
    id: "budget",
    label: "What's your budget?",
    helper: "Drag to dial it in.",
    type: "slider",
    min: 10,
    max: 500,
    step: 5,
    defaultValue: 120,
    defaultMin: 20,
    // The Knot's 2024 guest study puts the average wedding gift at $150, more
    // for close friends and family; anniversaries also run above the everyday
    // default (Dalia, 11/23).
    occasionDefaults: { wed: { min: 75, max: 250 }, anni: { min: 50, max: 200 } },
  },
];

// --- Conditional flow: which questions/options apply given current answers? ---

// Recipients whose age is obvious from the relationship (we skip the age question entirely).
const SKIP_AGE_RECIPIENTS = new Set(["grandparent"]);

// Per-recipient age-option hides. Each set lists age codes that don't apply
// to that recipient and should be removed from the quiz.
const HIDE_BABY_FOR = new Set(["partner", "parent", "coworker", "mentor", "self"]);
const HIDE_KID_FOR = new Set(["partner", "parent", "coworker", "mentor", "self"]);
const HIDE_TEEN_FOR = new Set(["parent", "coworker", "mentor"]); // partners and self can be teens
const HIDE_YOUNG_ADULT_FOR = new Set(["parent", "child"]); // a parent is older; Child means a kid up to 17
const HIDE_ADULT_FOR = new Set(["child"]);
const HIDE_SENIOR_FOR = new Set(["child"]);

// Per-age occasion-option hides. Babies, children, and teens don't have
// weddings, housewarmings, anniversaries, or new-baby gifts of their own,
// and the sympathy gifts are chosen for grown-ups.
// Teens keep "New job" (first jobs happen); babies and kids don't.
const HIDE_OCCASIONS_FOR_AGE: Record<string, Set<string>> = {
  baby: new Set(["housewarm", "wed", "baby", "anni", "newjob", "sympathy"]),
  kid:  new Set(["housewarm", "wed", "baby", "anni", "newjob", "sympathy"]),
  teen: new Set(["housewarm", "wed", "baby", "anni", "sympathy"]),
};

// Per-age interest hides (Dalia, 10/13): interests that make no sense for a
// baby or a little one are left out of the quiz and the Adjust panel.
const HIDE_INTERESTS_FOR_AGE: Record<string, Set<string>> = {
  baby: new Set(["gaming", "selfcare", "fitness", "food", "cooking", "pets", "wellness", "garden", "sports"]),
  kid:  new Set(["selfcare", "wellness", "organize"]),
};

// Typed "Other" occasions that mean an occasion we already offer. The
// shopper's own wording still shows on the results page; only scoring
// treats it as the built-in occasion. Anything unmatched stays "other".
const TYPED_OCCASION_ALIASES: { code: string; pattern: RegExp }[] = [
  // Grief comes first: "her mom died after surgery" must never bring up a get
  // well box, a holiday, or a farewell gift.
  { code: "sympathy", pattern: /\b(sympathy|condolences?|died|dying|death(?! by chocolate)|passed (away|on)|passing of|funeral|memorial(?! day)|bereave(d|ment)|grie(f|ving)|mourning|miscarriage|stillb(irth|orn)|in memory|loss of (?!\d|(a |his |her |their |my )?job|(some |the )?(weight|pounds|hair|hearing))|lost (his|her|their|my|a|an|our) (wife|husband|partner|spouse|mom|mother|mum|dad|father|parents?|son|daughter|child|baby|brother|sister|sibling|friend|grand\w+|aunt|uncle|cousin|dog|cat|pet|loved one))\b/i },
  { code: "holi", pattern: /\b(christmas|xmas|x-mas|c?hanukk?ah|kwanzaa|diwali|eid|lunar new year|holidays?|secret santa|weihnachten|navidad|no[eë]l|natale|kerst(mis)?|saint[\s-]?nicolas|sinterklaas|amigo (oculto|secreto|invisible))\b/i },
  // Hidden occasions: no quiz tile, only reached by typing them (see
  // HIDDEN_OCCASIONS in gifts.ts). Farewell comes before New Job so
  // "leaving my job" or "lost his job" never reads as a congratulations.
  { code: "mitzvah", pattern: /\b(bar|bat|bas|b'?nai|bnei)[\s-]*mitzvah?\b|\bmitzvah\b/i },
  { code: "farewell", pattern: /\b(farewell|going[\s-]away|leaving|last day|moving away|good-?bye|parting|laid off|lay-?off|let go|lost (his|her|their|my|a) job|job loss|retir(e|es|ed|ing|ement))\b/i },
  // Not sobriety ("one year in recovery") and not "sick of work".
  { code: "getwell", pattern: /^(?!.*\b(sober|sobriety|addiction|in recovery(?! from))\b).*\b(get(ting)? well|feel(ing)? better|recover(y|ing)|post[\s-]?op|surgery|in (the )?hospital|chemo(therapy)?|sick(?! (of|days?)\b)|injury|injured|(broken?|sprained) (his |her |their |my |a )?(leg|arm|ankle|wrist|foot|hip|bone|collarbone))\b/i },
  // Thanks and parent days before anniversary, so "work anniversary" and
  // "job well done" read as appreciation (Dalia, 11/24).
  { code: "appreciate", pattern: /\b(work anniversary|job well done|well done|great job|kudos|boss['’]?s? day|(mother|father|mom|dad|mum)['’]?s?['’]? day)\b/i },
  // Anniversary before Wedding, so "wedding anniversary" is an anniversary.
  { code: "anni", pattern: /\b(anniversary|anniversaries|val[ei]ntine['’]?s?( day)?)\b/i },
  { code: "wed", pattern: /\b(weddings?|bridal|bride|groom|newlyweds?|engaged|engagement|elop(e|ed|ing|ement)|just married|honeymoon)\b/i },
  // "Baby" typed on its own means a new baby; "our baby's birthday" doesn't.
  { code: "baby", pattern: /\b(baby shower|new baby|newborn|gender reveal|sip and see|push present|expecting)\b|^\s*(a |the )?baby( gift| present)?\s*$/i },
  { code: "newjob", pattern: /\b(new job|first job|new gig|job offer|promotion|promoted|new role|new position)\b/i },
];

/** The question's label in the shopper's own words: "you" when they picked "Treat myself". */
export function questionLabel(q: Question, answers: Answers): string {
  return answers.recipient === "self" && q.selfLabel ? q.selfLabel : q.label;
}

/** Built-in occasion code for a typed "Other" occasion, or null if it is genuinely new. */
export function typedOccasionCode(text: string | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  return TYPED_OCCASION_ALIASES.find((a) => a.pattern.test(t))?.code ?? null;
}

/** Answers as the scorer should see them: a typed holiday counts as Holiday, and so on. */
export function scoringAnswers(answers: Answers): Answers {
  if (answers.occasion !== "other") return answers;
  const code = typedOccasionCode(answers.occasionOther);
  return code ? { ...answers, occasion: code } : answers;
}

/** Where the budget slider starts for these answers: the occasion's range if it has one, else the default. */
export function sliderStart(q: SliderQuestion, answers: Answers): { min?: number; max: number } {
  const occ = scoringAnswers(answers).occasion; // a typed "wedding" starts like Wedding
  const o = occ ? q.occasionDefaults?.[occ] : undefined;
  return o ?? { min: q.defaultMin, max: q.defaultValue };
}

/**
 * True when the budget still sits exactly where the slider started, so a
 * shopper who goes back and changes the occasion gets the new occasion's
 * starting range instead of the old one.
 */
export function budgetAtStart(answers: Answers): boolean {
  const q = QUESTIONS.find((x) => x.id === "budget");
  if (!q || q.type !== "slider" || answers.budget === undefined) return false;
  const s = sliderStart(q, answers);
  return answers.budget === s.max && answers.budgetMin === s.min;
}

export function getActiveQuestions(answers: Answers): Question[] {
  return QUESTIONS.filter((q) => {
    if (q.id === "age" && answers.recipient && SKIP_AGE_RECIPIENTS.has(answers.recipient)) return false;
    // A sympathy gift isn't about vibe (Dalia, 10/4), so that question is skipped.
    if (q.id === "vibe" && answers.occasion === "sympathy") return false;
    return true;
  });
}

export function getActiveOptions(q: Question, answers: Answers): Option[] {
  if (q.type === "slider") return [];

  if (q.id === "age" && answers.recipient) {
    const r = answers.recipient;
    return q.options.filter((o) => {
      if (o.v === "baby" && HIDE_BABY_FOR.has(r)) return false;
      if (o.v === "kid" && HIDE_KID_FOR.has(r)) return false;
      if (o.v === "teen" && HIDE_TEEN_FOR.has(r)) return false;
      if (o.v === "twenty" && HIDE_YOUNG_ADULT_FOR.has(r)) return false;
      if (o.v === "adult" && HIDE_ADULT_FOR.has(r)) return false;
      if (o.v === "senior" && HIDE_SENIOR_FOR.has(r)) return false;
      return true;
    });
  }

  if (q.id === "occasion" && answers.age && HIDE_OCCASIONS_FOR_AGE[answers.age]) {
    const hidden = HIDE_OCCASIONS_FOR_AGE[answers.age];
    return q.options.filter((o) => !hidden.has(o.v));
  }

  if (q.id === "interests" && answers.age && HIDE_INTERESTS_FOR_AGE[answers.age]) {
    const hidden = HIDE_INTERESTS_FOR_AGE[answers.age];
    return q.options.filter((o) => !hidden.has(o.v));
  }

  return q.options;
}

const question = (id: keyof Answers) => QUESTIONS.find((x) => x.id === id) as Question;

/**
 * Drop answers the quiz would not ask or offer for the rest of the answers:
 * an age after the recipient changed to one that skips it, an interest
 * hidden for the age, and codes the quiz no longer has (or does not offer
 * yet) arriving from an old share link or a saved session.
 */
export function reconcileAnswers(a: Answers): Answers {
  const next = { ...a };
  const active = getActiveQuestions(next).map((x) => x.id);
  if (!active.includes("age")) delete next.age;
  if (next.age && !getActiveOptions(question("age"), next).some((o) => o.v === next.age)) delete next.age;
  if (next.occasion && !getActiveOptions(question("occasion"), next).some((o) => o.v === next.occasion)) {
    delete next.occasion;
    delete next.occasionOther;
  }
  if (next.occasion !== "other") delete next.occasionOther;
  if (!active.includes("vibe")) delete next.vibe;
  if (next.interests) {
    const allowed = new Set(getActiveOptions(question("interests"), next).map((o) => o.v));
    next.interests = next.interests.filter((v) => allowed.has(v));
  }
  return next;
}

const STORAGE_KEY = "giftpicker_answers_v1";

export function saveAnswers(answers: Answers): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  } catch {
    // sessionStorage can throw in private mode or if full, fail silently
  }
}

export function loadAnswers(): Answers {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? reconcileAnswers(JSON.parse(raw) as Answers) : {};
  } catch {
    return {};
  }
}

export function clearAnswers(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }
}

/**
 * Map the internal v-codes stored in `Answers` (e.g. `partner`, `twenty`,
 * `bday`, `cooking`) to the human labels the user actually clicked
 * (`Partner`, `Young adult`, `Birthday`, `Cooking`). Used before we ship
 * answers out to the Apps Script, the Feedback and Requests sheets
 * read much better when they show the same words the user saw.
 *
 * Unknown codes (e.g. the "NEW: <typed text>" occasion override set by
 * Quiz.tsx for free-text occasions) pass through unchanged. The
 * `occasionOther` field is intentionally dropped from the output, its
 * content has already been folded into `occasion` at the call site.
 */
export function humanizeAnswers(answers: Answers): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  const choiceLabel = (qid: keyof Answers, code: string | undefined): string | undefined => {
    if (code === undefined) return undefined;
    const q = QUESTIONS.find((x) => x.id === qid);
    if (!q || q.type !== "choice") return code;
    return q.options.find((o) => o.v === code)?.l ?? code;
  };

  const multiLabels = (qid: keyof Answers, codes: string[] | undefined): string[] | undefined => {
    if (codes === undefined) return undefined;
    const q = QUESTIONS.find((x) => x.id === qid);
    if (!q || q.type !== "multi") return codes;
    return codes.map((v) => q.options.find((o) => o.v === v)?.l ?? v);
  };

  const recipient = choiceLabel("recipient", answers.recipient);
  if (recipient !== undefined) out.recipient = recipient;

  const age = choiceLabel("age", answers.age);
  if (age !== undefined) out.age = age;

  // Free-text "Other" occasions: if the caller hasn't already baked the
  // typed text into `occasion` (e.g. Quiz.tsx overrides it to "NEW: …"
  // for Requests), surface the user's wording here so the Feedback
  // sheet doesn't just say "Other".
  if (answers.occasion === "other" && answers.occasionOther) {
    out.occasion = answers.occasionOther;
  } else {
    const occ = choiceLabel("occasion", answers.occasion);
    if (occ !== undefined) out.occasion = occ;
  }

  const interests = multiLabels("interests", answers.interests);
  if (interests !== undefined) out.interests = interests;

  const vibe = multiLabels("vibe", answers.vibe);
  if (vibe !== undefined) out.vibe = vibe;

  if (answers.budget !== undefined) {
    out.budget = typeof answers.budgetMin === "number" ? `${answers.budgetMin}-${answers.budget}` : answers.budget;
  }
  if (answers.gender && answers.gender !== "any") {
    out.gender = GENDER_OPTIONS.find((g) => g.v === answers.gender)?.l ?? answers.gender;
  }
  if (answers.amazonOnly) out.store = "Amazon only";

  return out;
}
