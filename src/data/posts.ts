/**
 * Blog posts, stored in the repo as plain data (no CMS). The React pages in
 * src/components/Blog.tsx and the Cloudflare worker (workers-site/index.js,
 * which prerenders /blog and /blog/:slug for crawlers and lists the posts in
 * /sitemap.xml) both read this file, so keep it free of browser-only code.
 *
 * Text may hold inline links written as [label](href). An href of
 * "gift:r123" links to that gift's page (/gift/r123); anything else is used
 * as given (for example /blog/other-slug). A gift link whose gift is no longer
 * live on the site renders as plain text, and a retired gift drops out of its
 * card row, so check posts against the catalog when gifts are retired.
 *
 * Every gift referenced here must be live on the site (Status Live and Review
 * status TRUE in the Gifts sheet); `npm test` checks this against the live
 * catalog (scripts/check-posts.mjs). Free ideas (a handwritten note, a
 * playlist) stay plain text with no link. House style: no em-dashes, the
 * Oxford comma, US spelling, and no Presently mentions in gift guides (posts about
 * GiftPicker's own history may name it; see STORY_POSTS in scripts/logic.test.ts).
 */

export type PostBlock =
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  /** A row of gift cards, by sheet ID. */
  | { kind: "gifts"; ids: string[] }
  /** A wide image (a product screenshot or graphic) in public/, with its pixel size. */
  | { kind: "image"; src: string; alt: string; width: number; height: number };

export type Post = {
  slug: string;
  /** The H1, and with " · GiftPicker" added the title tag, unless metaTitle is set. */
  title: string;
  /** A shorter title tag, for when the H1 plus " · GiftPicker" runs past 60 characters. */
  metaTitle?: string;
  /** Meta description and the blurb on /blog: 155 characters or fewer, unique per post. */
  description: string;
  /** Slugs of two or three related posts, linked at the end of the post. */
  related?: string[];
  /** ISO date, YYYY-MM-DD. */
  published: string;
  updated?: string;
  /**
   * Opening photo under the byline: `src` is the path without the size suffix, with
   * `${src}-1600.jpg` and `${src}-800.jpg` in public/ (16:9). Free stock photos only.
   */
  hero?: { src: string; alt: string };
  /** Lead paragraphs, set larger than the body. */
  intro: string[];
  body: PostBlock[];
  /** One or two sentences above the quiz button at the end of the post. */
  cta: string;
};

export type InlineSegment = { text: string; href?: string; giftId?: string };

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Split text with [label](href) links into plain and linked segments. */
export function parseInline(src: string): InlineSegment[] {
  const out: InlineSegment[] = [];
  let last = 0;
  for (const m of src.matchAll(LINK_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: src.slice(last, at) });
    const [, label, href] = m;
    if (href.startsWith("gift:")) {
      const giftId = href.slice(5);
      out.push({ text: label, href: `/gift/${giftId}`, giftId });
    } else {
      out.push({ text: label, href });
    }
    last = at + m[0].length;
  }
  if (last < src.length) out.push({ text: src.slice(last) });
  return out;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2026-10-17" → "October 17, 2026", without time zones shifting the day. */
export function formatPostDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * Gifts added to the sheet for these posts that Dalia has not approved yet
 * (Status Live, Review status FALSE), from
 * ~/Sites/gift-picker-batches/blog/batch_presently_gifts.json. Until a gift is
 * in the live catalog it reads as plain text with no card; once she approves it,
 * it links and shows its card on its own. `npm test` (scripts/check-posts.mjs)
 * reports these as pending, says when one has gone live (then delete its entry
 * here), and fails if she rejects one, so its sentence can be rewritten.
 */
export const PENDING_GIFTS: Record<string, { name: string; presentlySource: string }> = {
};

export function isPendingGift(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(PENDING_GIFTS, id);
}

/**
 * Where a text segment links, or null to show it as plain text. A gift link
 * stays a link while its gift is live. `live` is null when the catalog isn't
 * known (still loading, or it failed to load): then established gifts keep
 * their links, and pending gifts wait until the catalog confirms them.
 */
export function segmentHref(seg: InlineSegment, live: Set<string> | null): string | null {
  if (!seg.href) return null;
  if (seg.giftId && (live ? !live.has(seg.giftId) : isPendingGift(seg.giftId))) return null;
  return seg.href;
}

/** The posts that recommend a gift, newest first (for "Featured in" on gift pages). */
export function postsFeaturing(giftId: string): Post[] {
  return POSTS.filter((p) => postGiftIds(p).includes(giftId));
}

/** The page's <title>: 60 characters or fewer (checked in scripts/logic.test.ts). */
export function postTitleTag(post: Post): string {
  return post.metaTitle ?? `${post.title} · GiftPicker`;
}

/** The post's share image file (1200x630, in public/blog/og/, made by scripts/make-share-images.mjs). */
export function postShareImage(post: Post): string {
  return `/blog/og/${post.slug}.jpg`;
}

/** The share image URL for og:image; the date makes social sites fetch it again after an update. */
export function postShareImageUrl(post: Post): string {
  return `${postShareImage(post)}?v=${post.updated ?? post.published}`;
}

/** Two or three posts to link at the end of a post: its `related` list, topped up with the newest others. */
export function relatedPosts(post: Post, count = 3): Post[] {
  const picked = (post.related ?? []).map(findPost).filter((p): p is Post => !!p && p.slug !== post.slug);
  for (const p of POSTS) {
    if (picked.length >= count) break;
    if (p.slug !== post.slug && !picked.includes(p)) picked.push(p);
  }
  return picked.slice(0, count);
}

export function findPost(slug: string): Post | undefined {
  return POSTS.find((p) => p.slug === slug);
}

/** Every gift ID a post mentions, in order of first appearance (card rows and inline links). */
export function postGiftIds(post: Post): string[] {
  const ids: string[] = [];
  const add = (id: string) => {
    if (!ids.includes(id)) ids.push(id);
  };
  const scan = (text: string) => parseInline(text).forEach((s) => s.giftId && add(s.giftId));
  post.intro.forEach(scan);
  for (const b of post.body) {
    if (b.kind === "gifts") b.ids.forEach(add);
    else if (b.kind === "list") b.items.forEach(scan);
    else if (b.kind !== "image") scan(b.text);
  }
  return ids;
}

/** The real date the current text was written; published dates are spread over the months before it. */
const REVISED = "2026-10-18";

const ALL_POSTS: Post[] = [
  {
    slug: "cool-gifts-for-teens",
    title: "Cool gifts for teens, sorted by what they're into",
    metaTitle: "Cool gifts for teens by interest · GiftPicker",
    description:
      "Cool gifts for teens, sorted by what they love: music, photos, gaming, sports, beauty, art, books, and snacks, with plenty of ideas under $50.",
    related: ["holiday-gifts-for-kids-by-age", "gifts-for-your-brother-or-sister", "last-minute-gifts-by-email"],
    published: "2026-12-22",
    hero: { src: "/blog/hero/cool-gifts-for-teens", alt: "Five friends sitting in a circle at a skate park with their skateboards and backpacks, two of them posing for a selfie on a small camera" },
    intro: [
      "Teenagers know exactly what they like, and they'll be honest about what they don't! The good news is that you don't have to keep up with every trend to get this right. Start with what they do on a free afternoon, and you're most of the way there.",
      "We sorted these by interest, from beat makers to snack boxes, so find the section that sounds like your teen. If two sound right, you have options!",
      "Shopping with $25 to $50? Look at the bead kit, the mini hoop, the drawing tablet, the sneaker book, and the small gifts near the end.",
    ],
    body: [
      { kind: "h2", text: "Gifts for teens who love music" },
      {
        kind: "p",
        text: "If music is on from the moment they wake up, help them start making some of their own.",
      },
      {
        kind: "p",
        text: "Future producers will love Akai's [MPK Mini IV](gift:r752), a small keyboard with drum pads that plugs into a laptop and has more than 1,000 sounds. If your teen runs the playlist at every party, the [DDJ-FLX2](gift:r755) is a beginner DJ controller that works with a phone and helps match the tempo from one song to the next. Have they been learning on a borrowed guitar? Fender's [CD-60S acoustic pack](gift:r639) gets them their own, along with a gig bag, strap, picks, spare strings, and a free three-month trial of Fender's online lessons.",
      },
      { kind: "gifts", ids: ["r752", "r755", "r639"] },

      { kind: "h2", text: "Gifts for teens who take all the photos" },
      {
        kind: "p",
        text: "Film is a fun change for anyone with thousands of photos on their phone.",
      },
      {
        kind: "p",
        text: "The [Polaroid Now starter set](gift:r371) is great for the teen who documents every sleepover. It comes with a pack of film, so they can start shooting right away. If they love the look of old family albums, Kodak's [Ektar H35N](gift:r446) is a reusable film camera that gets 72 photos out of a single roll. Pick up some 35mm film to go with it, and offer to cover the first round of developing.",
      },
      { kind: "gifts", ids: ["r371", "r446"] },

      { kind: "h2", text: "Gifts for teen gamers" },
      {
        kind: "p",
        text: "Find out what they play on first, since a controller or a gift card has to match.",
      },
      {
        kind: "p",
        text: "Does your teen sleep through every alarm? Nintendo's [Alarmo](gift:r846) wakes them up with music and sound effects from games like Super Mario Odyssey and Zelda: Breath of the Wild. If most of their games are on their phone, the [Backbone One](gift:r463) turns a phone with a USB-C port into a handheld console. For computer games, 8BitDo's [Ultimate 2C](gift:r394) is a wired controller that comes in mint, peach, or green and costs about $20.",
      },
      { kind: "gifts", ids: ["r846", "r463", "r394"] },

      { kind: "h2", text: "Gifts for sporty teens" },
      {
        kind: "p",
        text: "They probably have the gear for their own sport, so go for something they can do between practices.",
      },
      {
        kind: "p",
        text: "Anyone who treats the laundry basket like a basketball hoop needs SKLZ's [over-the-door hoop](gift:r904). It has a rim that snaps back like a real one, and it hangs up without any tools. Penny's [22-inch cruiser](gift:r1205) is a small, light skateboard for rolling over to a friend's house. And if they followed every game of the World Cup, adidas's [Trionda ball](gift:r1198) is a replica of the one the players used, made for the backyard or the park.",
      },
      { kind: "gifts", ids: ["r904", "r1205", "r1198"] },

      { kind: "h2", text: "Gifts for a teen's bedroom" },
      {
        kind: "p",
        text: "A teenager's room is where they do homework, see their friends, and hide from their siblings, so a cozy upgrade will get plenty of use.",
      },
      {
        kind: "p",
        text: "Friends over every weekend? The [Cloud Nine shag rug](gift:r175) makes the floor soft enough to camp out on, and it starts at 3 by 5 feet for smaller rooms. Some teens do all their homework in bed no matter how nice the desk is, and Pottery Barn's [sherpa backrest pillow](gift:r174) makes that a lot more comfortable. The cover comes off to clean.",
      },
      { kind: "gifts", ids: ["r175", "r174"] },

      { kind: "h2", text: "Gifts for teens who love beauty" },
      {
        kind: "p",
        text: "Sets are great here, because they can try a few and pick a favorite.",
      },
      {
        kind: "p",
        text: "Summer Fridays' [Neapolitan Lip Trio](gift:r438) is made for anyone with a lip balm in every pocket, with three full-size balms in vanilla, chocolate, and strawberry shades. Does your teen wear a different scent every day? Sol de Janeiro's [perfume mist set](gift:r440) has three to choose from, for hair and body. And if they've been eyeing the fancy counter at the mall, Dior's [Lip Glow Oil](gift:r442) is a cherry gloss that feels like a big deal at $42.",
      },
      { kind: "gifts", ids: ["r438", "r440", "r442"] },

      { kind: "h2", text: "Gifts for teens who like art and crafts" },
      {
        kind: "p",
        text: "Pick a project they can keep, wear, or show off when it's done.",
      },
      {
        kind: "p",
        text: "If they draw in the margins of every notebook, Wacom's [Intuos tablet](gift:r788) plugs into a computer so they can start making digital art. BaubleBar's [bead kit](gift:r1283) is for the teen with charms hanging off every bag. It has 275 beads and letters, enough for six bag charms, so there's plenty to share with friends. If they've already tried knitting or crochet, Harrisville Designs' [LapLoom kit](gift:r721) is a good next step, with a wooden loom, wool yarn, and illustrated instructions for a first wall hanging or small purse. Fans of all things tiny will love Rolife's [book nook kit](gift:r738), a miniature street with working lights that slides in between the books on a shelf. It takes about seven hours, so it's a nice one to do together.",
      },
      { kind: "gifts", ids: ["r788", "r1283", "r721", "r738"] },

      { kind: "h2", text: "Gifts for teens who are never home" },
      {
        kind: "p",
        text: "Some teens are hardly around between practice, friends, and work, so give them something that goes along for the ride.",
      },
      {
        kind: "p",
        text: "BÉIS's [Sport Duffle Backpack](gift:r1223) is for the one who lives out of a gym bag. It fits in a locker, and the backpack straps tuck away when they'd rather carry it over a shoulder. If their plans usually involve a park or an outdoor concert, Matador's [Pocket Blanket](gift:r936) gives them a dry place to sit, then folds into a pouch small enough for a jacket pocket.",
      },
      { kind: "gifts", ids: ["r1223", "r936"] },

      { kind: "h2", text: "Gifts for teens who love to read" },
      {
        kind: "p",
        text: "Not sure what they've already read? Go with a subject they love.",
      },
      {
        kind: "p",
        text: "Puzzle lovers will like the young adult edition of [The Code Book](gift:r1300), which tells the story of secret codes, from ancient ciphers to modern encryption. M.T. Anderson's [Feed](gift:r1301) is for the reader who likes their science fiction a little dark. It's set in a future where everyone has the internet wired into their brain. And if there's a sneakerhead in the family, Taschen's [Sneaker Freaker](gift:r1210) is a compact encyclopedia of rare pairs and the stories behind them.",
      },
      { kind: "gifts", ids: ["r1300", "r1301", "r1210"] },

      { kind: "h2", text: "Gifts for teens who like to cook (or just eat)" },
      {
        kind: "p",
        text: "Some teens are back in the kitchen an hour after dinner, so help them cook something new or send snacks they haven't tried.",
      },
      {
        kind: "p",
        text: "[Cooking with Marshmello](gift:r696) is a fun first cookbook for a teen who'd like to make their own snacks. It's by the DJ, with 75 easy recipes like matcha bubble tea and Flamin' Hot mozzarella onion rings, plus videos to follow along with. If yours will try anything once, Bokksu's [Japanese snack box](gift:r470) brings 20 or so snacks and a tea from family makers across Japan, with a guide to each one. It's a monthly subscription at about $40 a box, so check how many months you're signing up for.",
      },
      { kind: "gifts", ids: ["r696", "r470"] },

      { kind: "h2", text: "Small gifts for teens, under $30" },
      {
        kind: "p",
        text: "There's plenty to love at this price! The Code Book, Feed, and the 8BitDo controller are $20 or less, the World Cup ball is $28, and here are two more.",
      },
      {
        kind: "p",
        text: "Parks Project's [Zion hat](gift:r1288) has a retro national park patch on the front, for the teen who'd rather be on a trail. If they grew up on Lilo & Stitch, Stoney Clover Lane's [Angel and Stitch patch](gift:r1290) dresses up a backpack or a jean jacket.",
      },
      { kind: "gifts", ids: ["r1288", "r1290"] },

      { kind: "h2", text: "How much to spend on a gift for a teenager" },
      {
        kind: "p",
        text: "If you're an aunt, uncle, or family friend, $25 to $50 is a comfortable range. The mini hoop, the drawing tablet, the bead kit, the Pocket Blanket, the sneaker book, and the Dior gloss all fit. For a big birthday or a graduation, a few relatives can go in together on the guitar, the DJ controller, or the Polaroid set.",
      },

      { kind: "h2", text: "A few tips before you buy" },
      {
        kind: "list",
        items: [
          "A brother or sister usually knows what they've been hinting at, and what they already have.",
          "If the gift needs something to go with it, like film or batteries, wrap that too.",
          "Shopping for younger kids as well? Our [gifts for kids by age](/blog/holiday-gifts-for-kids-by-age) start with toddlers and have more ideas for teens.",
        ],
      },
    ],
    cta: "Still not sure what they'd like? Tell the quiz about your teen and your budget, and it will rank gifts from our catalog.",
  },

  {
    slug: "last-minute-gifts-by-email",
    title: "Last-minute gifts you can send by email",
    metaTitle: "Last-minute digital gifts you can send by email · GiftPicker",
    description:
      "Last-minute Christmas and birthday gifts you can email in minutes, from theater and concert tickets to a year of puzzles, hiking maps, or AI tools.",
    related: ["last-minute-amazon-gifts", "gifts-for-men-who-say-they-dont-need-anything", "secret-santa-gift-ideas"],
    published: "2026-12-05",
    hero: { src: "/blog/hero/last-minute-gifts-by-email", alt: "A concert stage lit by hundreds of candles, with empty chairs and music stands waiting for the players" },
    intro: [
      "Maybe the party is tomorrow, or the package you ordered is stuck somewhere between two warehouses. There's still time to give something great, because every gift on this list is a digital gift you can send by email in a few minutes.",
      "Most of them let you pick the delivery date and write a short note, and you can print the code if you'd rather hand it over in a card. You can usually choose the amount, too. A year of a puzzle or hiking app costs about $35 to $70, and $100 or more covers theater seats or a weekend away.",
    ],
    body: [
      { kind: "h2", text: "For a night at a show" },
      {
        kind: "p",
        text: "Tickets give you both something to look forward to after the holidays. Shows depend on where they live, so check for a theater or venue near them before you buy.",
      },
      {
        kind: "p",
        text: "If your friend knows every word of Hamilton, a [TodayTix gift card](gift:r875) pays for Broadway and Off-Broadway seats in New York, plus shows in Chicago, Los Angeles, San Francisco, and Washington, D.C. For parents who'd love a fancy evening without the fuss, Fever's [Candlelight concert gift card](gift:r700) works at any Candlelight show in the US, where string quartets and pianists play everything from classical favorites to Taylor Swift by candlelight. And for the one who's always hunting for the next great band, a [Sofar Sounds gift card](gift:r698) pays for small concerts in living rooms, shops, and other surprising spaces in more than 400 cities. The address only arrives shortly before the show, so every concert starts with a little mystery.",
      },
      { kind: "gifts", ids: ["r875", "r700", "r698"] },

      { kind: "h2", text: "For the record collector and the musician" },
      {
        kind: "p",
        text: "Music fans already have a streaming app, so give them a way to own the albums they love or learn to play their own.",
      },
      {
        kind: "p",
        text: "For the friend with strong opinions about vinyl, a [Bandcamp gift card](gift:r878) buys albums, records, and merch straight from independent artists, and most of each sale goes to the musicians. You can email it or print it with artist-designed card art. If they've always wanted to play guitar or piano, a [Music & Arts e-gift card](gift:r1139) pays for private lessons at more than 250 stores, with teachers for over 20 instruments, so check for a store near them first.",
      },
      { kind: "gifts", ids: ["r878", "r1139"] },

      { kind: "h2", text: "For the hiker, the camper, and the traveler" },
      {
        kind: "p",
        text: "These pay for the trip itself or the app that plans it, and they get to choose the dates.",
      },
      {
        kind: "p",
        text: "For the friend who spends every weekend on a trail, [AllTrails Plus](gift:r1020) adds downloadable maps for hikes without cell service, wrong-turn alerts, and live location sharing, so someone at home always knows where they are. Couples who'd rather sleep under the stars can book tent sites, cabins, and treehouses on farms, ranches, and vineyards with a [Hipcamp gift card](gift:r680), and the balance never expires. And if a family member has been talking about a trip for months, an [Airbnb gift card](gift:r309) goes toward any stay or experience they book.",
      },
      { kind: "gifts", ids: ["r1020", "r680", "r309"] },

      { kind: "h2", text: "For someone who wants to learn something new" },
      {
        kind: "p",
        text: "A class gives them a reason to finally make time for the thing they keep saying they'd love to try.",
      },
      {
        kind: "p",
        text: "For the friend who stays up watching space documentaries, a year's membership in [The Planetary Society](gift:r1019), the nonprofit Carl Sagan co-founded, brings live virtual events, free classes, and The Planetary Report magazine, and their name gets flown on select space missions. The gift arrives as a printable certificate in your confirmation email. If they're planning a big trip, a year of [Babbel](gift:r748) teaches the language of their choice in short daily lessons with speaking practice. And for the friend who'd rather learn with their hands, a [CourseHorse gift card](gift:r1017) pays for classes from pottery and improv to couples cooking and wine tasting, in person in cities around the country or live online.",
      },
      { kind: "gifts", ids: ["r1019", "r748", "r1017"] },

      { kind: "h2", text: "For the friend with a side project" },
      {
        kind: "p",
        text: "Some friends spend every spare evening building something, whether it's an app, a small business, or a tool for their team at work.",
      },
      {
        kind: "p",
        text: "For the engineer or founder who always has a project going, a [Claude Pro gift membership](gift:r620) gives them more time with Anthropic's AI assistant than the free plan allows, plus Claude Code for writing and fixing code right from their terminal. You can give 1, 3, 6, or 12 months. If they'd like to pick up a new skill for the project, a [Udemy course](gift:r306) on the language or tool they've been meaning to try arrives by email on the date you choose, and it stays in their account for good.",
      },
      { kind: "gifts", ids: ["r620", "r306"] },

      { kind: "h2", text: "For the friend who never takes a day off" },
      {
        kind: "p",
        text: "Some people would love nothing more than a little time that's just for them, whether it's five minutes or a whole afternoon. If you give them the break, they don't have to feel guilty about taking it.",
      },
      {
        kind: "p",
        text: "If they text you their Wordle score every morning, a year of [New York Times Games](gift:r1124) adds the daily Crossword, Spelling Bee, Connections, and Strands, plus years of past puzzles for a quiet coffee break. For the one who's always running between meetings, a [Heyday gift card](gift:r1003) books a 50-minute facial that starts with a look at their skin, at studios in 15 states and Washington, D.C., so check for one nearby first. And for the friend who keeps meaning to get back to yoga, a [Down Dog membership](gift:r314) builds them a new yoga, HIIT, or meditation class every time they open the app, at the length and level they pick, so they can fit one in before work.",
      },
      { kind: "gifts", ids: ["r1124", "r1003", "r314"] },

      { kind: "h2", text: "Tips for giving a gift by email" },
      {
        kind: "list",
        items: [
          "Schedule it for a time they'll see it, like the morning of their birthday, and send a quick text so it doesn't sit unnoticed in a spam folder.",
          "If you're celebrating in person, print the code and tuck it into a card with their favorite chocolate bar, so there's still something to unwrap.",
          "For tickets and classes, a gift card lets them pick a date that works, which is easier than guessing their schedule.",
          "If the gift needs a quick setup step, like redeeming a code or creating an account, mention it in your message so it doesn't sit unused in their inbox.",
        ],
      },
    ],
    cta: "Not sure which one fits? The quiz asks a few quick questions about them, then suggests gifts from our catalog.",
  },

  {
    slug: "last-minute-amazon-gifts",
    title: "Last-minute Amazon gifts that still feel thoughtful",
    metaTitle: "Best last-minute Amazon gifts for Christmas · GiftPicker",
    description:
      "Last-minute Amazon gifts that still feel thoughtful, for cooks, coffee lovers, readers, music fans, kids, and dog people, plus how to check delivery dates.",
    related: ["last-minute-gifts-by-email", "stocking-stuffers-for-adults", "holiday-gifts-for-kids-by-age"],
    published: "2026-12-05",
    hero: { src: "/blog/hero/last-minute-amazon-gifts", alt: "A fluffy dog sitting on the doormat next to a stack of delivered boxes, looking up at whoever opened the door" },
    intro: [
      "It's okay, we've all been there. The shopping list is long, work gets crazy in December, and before you know it, the holidays are two days away and you still don't know what to get. Amazon Prime to the rescue! The hard part is finding something special between the phone chargers and the novelty socks.",
      "We went through our catalog and pulled the last-minute Christmas gifts we love that also sell on Amazon, from a camping coffee press to a first telescope. Most cost between $20 and $200, and prices can shift from day to day in December.",
    ],
    body: [
      { kind: "h2", text: "For the home cook" },
      {
        kind: "p",
        text: "Pick something they'll reach for every time they cook, whether it's a weeknight dinner or the big holiday meal.",
      },
      {
        kind: "p",
        text: "If your friend finishes every salad with a drizzle of something good, Acetaia Leonardi's [La Corte balsamic](gift:r521) is aged five years in barrels at a Modena estate founded in 1871 and comes in a wooden box with a hand-blown glass cruet. For whoever roasts the holiday turkey, the [MEATER Pro](gift:r373) is a wireless thermometer probe that sends the temperature to the MEATER app on their phone, so nobody has to keep opening the oven. Anyone who dreams of cooking in Italy will love [The Silver Spoon](gift:r1107), the English edition of Italy's classic home cookbook, with more than 2,000 traditional recipes.",
      },
      { kind: "gifts", ids: ["r521", "r373", "r1107"] },

      { kind: "h2", text: "For someone who can't start the day without coffee" },
      {
        kind: "p",
        text: "Most coffee lovers already have a brewer they swear by at home, so these three are for the cups they make everywhere else.",
      },
      {
        kind: "p",
        text: "If they won't go camping without real coffee, the [AeroPress Go](gift:r685) packs its press, scoop, stirrer, and filters into its own mug and brews a smooth cup in about two minutes. To go with it, VSSL's [Java G25 hand grinder](gift:r241) is machined from aluminum with 50 grind settings and packs down for camping, hiking, or travel, so they can grind their beans fresh wherever they are. And for the office or a hotel room, Steeped Coffee's [Lineup sampler](gift:r327) has 24 single-serve coffee bags across five roasts that brew in a mug like tea, with no machine at all.",
      },
      { kind: "gifts", ids: ["r685", "r241", "r327"] },

      { kind: "h2", text: "For the reader" },
      {
        kind: "p",
        text: "A book worth keeping on the shelf, or an easier way to read in bed, will get plenty of use over the winter.",
      },
      {
        kind: "p",
        text: "For the bookworm who reads long after the lights go out, the [Kindle Paperwhite](gift:r527) has a glare-free screen with adjustable warm light and a battery that lasts up to 12 weeks. Nature lovers will treasure the special edition of [Braiding Sweetgrass](gift:r968), which binds Robin Wall Kimmerer's essays on plants and gratitude in stamped linen with color illustrations. And if a friend is in the middle of a creative project, Rick Rubin's [The Creative Act](gift:r965) is a bestseller of short chapters on paying attention, getting started, and finishing.",
      },
      { kind: "gifts", ids: ["r527", "r968", "r965"] },

      { kind: "h2", text: "For the music fan" },
      {
        kind: "p",
        text: "These cover the new turntable owner, the bedroom producer, and whoever brings the playlist to every party.",
      },
      {
        kind: "p",
        text: "For the friend who just got a record player, Fleetwood Mac's [Rumours on vinyl](gift:r1042) has “Dreams,” “Go Your Own Way,” and “Don't Stop,” and it's still one of the best-selling vinyl albums in the US almost 50 years after it came out. For someone making music in a bedroom studio, Audio-Technica's [ATH-M40x headphones](gift:r512) have the flat, detailed sound musicians use for recording and mixing. Whoever always brings the playlist will get plenty of use from the [Bose SoundLink Flex](gift:r590), a compact, water-resistant speaker that can pair with a second one for stereo.",
      },
      { kind: "gifts", ids: ["r1042", "r512", "r590"] },

      { kind: "h2", text: "For someone who could use more sleep" },
      {
        kind: "p",
        text: "These three make bedtime a little nicer, and they get used every single night.",
      },
      {
        kind: "p",
        text: "For the friend who swears by their beauty sleep, Slip's [silk pillowcase](gift:r265) has an envelope closure and goes right in the washing machine. A light sleeper will appreciate the [Nodpod weighted sleep mask](gift:r1220), which rests gentle pressure on the eyes without a strap and blocks out the light. And if they hit snooze five times every morning, the [Hatch Restore 3](gift:r538) is a sunrise alarm, sound machine, and reading light in one, set up through the Hatch app.",
      },
      { kind: "gifts", ids: ["r265", "r1220", "r538"] },

      { kind: "h2", text: "For the outdoorsy one" },
      {
        kind: "p",
        text: "Gear that makes a campsite or a backyard a little cozier suits anyone who's happiest outside.",
      },
      {
        kind: "p",
        text: "Couples who love a lazy afternoon in the park can share the [ENO DoubleNest hammock](gift:r583), which fits two and stuffs into its own attached sack. The tree straps are sold separately, so add a set to your cart. For the friend who stays up talking by the campfire, the Barebones [Forest Lantern](gift:r536) is a rechargeable LED lantern with a vintage look that works just as well on the patio.",
      },
      { kind: "gifts", ids: ["r583", "r536"] },

      { kind: "h2", text: "For someone who deserves a treat" },
      {
        kind: "p",
        text: "Each of these turns an everyday routine, like washing up or painting their nails, into something to look forward to.",
      },
      {
        kind: "p",
        text: "For the friend whose nails are always done, Olive & June's [Mani System](gift:r436) is a complete at-home manicure kit with polish, a top coat, the Poppy handle that steadies the brush, and the tools to finish the job. Claus Porto's [nine mini soaps](gift:r1257) suit the host with the prettiest guest bathroom, and each one comes in its own colorful illustrated wrapper from the Portuguese soap house. And for the friend who never skips washing their face, however late it is, Elemis's [Pro-Collagen Cleansing Balm](gift:r923) melts off makeup and sunscreen, then rinses away as a light milk. It's a long-running favorite that most people wouldn't buy for themselves.",
      },
      { kind: "gifts", ids: ["r436", "r1257", "r923"] },

      { kind: "h2", text: "For the kids on your list" },
      {
        kind: "p",
        text: "Here are three that kids will still be playing with in February, from preschool age up. Our guide to [holiday gifts for kids](/blog/holiday-gifts-for-kids-by-age) has more ideas sorted by age.",
      },
      {
        kind: "p",
        text: "For the preschooler who loves a good story, [Storytime Chess](gift:r283) teaches the game through characters like King Shakey, who's afraid of bees, trees, and even his own knees, so kids as young as 3 learn how each piece moves. Kids 8 and up who love a loud game night will have a blast with [King of Tokyo](gift:r783), Richard Garfield's monster dice game for 2 to 6 players, where each round takes about 30 minutes. And for the young stargazer, Celestron's [FirstScope Moon telescope](gift:r718) works straight out of the box and comes wrapped in a Moon map that points out 10 features to find, like the craters Tycho and Copernicus. It even shows Saturn's rings!",
      },
      { kind: "gifts", ids: ["r283", "r783", "r718"] },

      { kind: "h2", text: "For the dog lover (and the dog)" },
      {
        kind: "p",
        text: "Every dog owner already has a leash and a bed, so look for something they wouldn't think to buy.",
      },
      {
        kind: "p",
        text: "For the friend who hates leaving the dog home alone during the workday, Petcube's [Bites 2 Lite](gift:r453) is a Wi-Fi camera with night vision and two-way audio, so they can check in, talk to the dog, and toss a treat from their phone. For the dog who finishes dinner in ten seconds flat, West Paw's [Toppl](gift:r882) is a treat puzzle made in the USA that can be filled with kibble or yogurt and frozen for a longer challenge. And for the owner with a Le Creuset Dutch oven on the stove, the brand's [stoneware pet bowl](gift:r451) comes in the same colors and is heavy enough that it won't slide across the floor at mealtime.",
      },
      { kind: "gifts", ids: ["r453", "r882", "r451"] },

      { kind: "h2", text: "Before you check out" },
      {
        kind: "list",
        items: [
          "Check the delivery date on each listing before you order, and if you have Prime, look for the Prime badge, since not every listing ships with it. Stock and shipping times change quickly in the last weeks before Christmas.",
          "Look at who's selling it. When a product is sold by the brand or by Amazon itself, you're less likely to end up with a knockoff.",
          "If you won't see them in person, ship it straight to their door and add a gift message so they know who it's from.",
          "If it's truly the last minute, our guide to [gifts that don't need shipping](/blog/last-minute-gifts-by-email) has ideas that arrive by email in minutes.",
        ],
      },
    ],
    cta: "Want more ideas from Amazon? Take the quiz, then tap Edit answers on your results and switch on Amazon only.",
  },

  {
    slug: "gifts-for-grandparents",
    title: "Gifts for grandparents who have everything",
    metaTitle: "Gifts for grandparents who have everything · GiftPicker",
    description:
      "Gift ideas for grandparents who have everything, from digital photo frames and birthday books to a recipe paddle, bird feeders, and homemade keepsakes.",
    related: ["gifts-for-mom-and-dad-from-morning-to-night", "last-minute-gifts-by-email", "gifts-for-men-who-say-they-dont-need-anything"],
    published: "2026-11-22",
    hero: { src: "/blog/hero/gifts-for-grandparents", alt: "A grandfather in a bucket hat and his teenage grandson standing side by side with their fishing rods, squinting at the water" },
    intro: [
      "Most grandparents will tell you they don't need a thing, and they mean it! What they love is anything that brings the family closer, whether that's a new photo of the grandkids or a family recipe they get to pass down.",
      "Below are ideas for grandparents who have everything: the ones who live far away, the photo lover, the storyteller, the cook, the birder, and the sports fan, plus a few sentimental gifts the grandkids can make at home.",
    ],
    body: [
      {
        kind: "p",
        text: "A grandparent gift doesn't need to be expensive. If the whole family wants to chip in, our guide to [gifts for Mom and Dad](/blog/gifts-for-mom-and-dad-from-morning-to-night) explains how to turn it into one family gift. If you're ordering anything personalized, leave extra time, since custom pieces take longer to make and ship.",
      },

      { kind: "h2", text: "For grandparents who live far away" },
      {
        kind: "p",
        text: "These two let them feel close to you every day, wherever you live.",
      },
      {
        kind: "p",
        text: "For the grandparent who misses everyone between visits, Uncommon Goods' [Long Distance Friendship Lamps](gift:r173) come as a pair: when you touch yours, theirs lights up with the same glow, wherever it is. Each lamp connects to home Wi-Fi, so plan to set theirs up on your next visit. For grandparents who love showing off pictures of the grandkids, the [Aura Carver digital frame](gift:r93) shows new photos as soon as anyone in the family sends them from a phone, so a first lost tooth can be on their side table by dinner. You can add the first photos in the Aura app before you wrap it.",
      },
      { kind: "gifts", ids: ["r173", "r93"] },

      { kind: "h2", text: "For the one who keeps every family photo" },
      {
        kind: "p",
        text: "If every shelf in their house has a family photo on it, help them show off the favorites properly.",
      },
      {
        kind: "p",
        text: "For the grandparent who still keeps a calendar on the desk, Artifact Uprising's [brass easel photo calendar](gift:r493) prints twelve of your family photos on thick card stock, one for every month. For the one whose fridge is covered in crayon art, photograph the grandkids' latest masterpiece and have Printique print it on a [glass panel](gift:r1265) with a stand, so it can sit on a shelf like a real piece of art.",
      },
      { kind: "gifts", ids: ["r493", "r1265"] },

      { kind: "h2", text: "For the family storyteller" },
      {
        kind: "p",
        text: "Every family has someone who remembers how everything happened, and these three get them talking.",
      },
      {
        kind: "p",
        text: "For the grandparent who loves to tell you what life was like when they were young, the [New York Times Custom Birthday Book](gift:r729) collects the front page from their birthday in every year since they were born, bound with their name stamped on the cover. If they've lived in a few places or traveled a lot, a [push pin travel map](gift:r357) comes with 1,000 pins in 10 colors, and the grandkids can help mark each place while hearing the story behind it. And for a smaller gift, [Letters to My Grandchild](gift:r876) is a book of 12 fold-and-seal letters with prompts, which they fill in now and date for a grandchild to open years from now.",
      },
      { kind: "gifts", ids: ["r729", "r357", "r876"] },

      { kind: "h2", text: "For the cook in the family" },
      {
        kind: "p",
        text: "In a lot of families, every visit ends up in Grandma's or Grandpa's kitchen, and these are for the one who runs it.",
      },
      {
        kind: "p",
        text: "For the grandparent who bakes the cake for every family birthday, Juliska's [Berry & Thread cake stand](gift:r1274) is a 14-inch ceramic stand with a scalloped rim and raised berry and vine details, pretty enough to leave out on the counter between parties. For the one whose recipes everyone asks for, Uncommon Goods will etch a family recipe in the original handwriting onto a wooden [serving paddle](gift:r359), so it stays in the family. And for the cook who keeps a bottle of good oil by the stove, Flamingo Estate's [personalized olive oil](gift:r1253) comes in a gift box with a custom label that carries your own message.",
      },
      { kind: "gifts", ids: ["r1274", "r359", "r1253"] },

      { kind: "h2", text: "For quiet evenings at home" },
      {
        kind: "p",
        text: "These are for the grandparent who wants to put their feet up once the grandkids go home.",
      },
      {
        kind: "p",
        text: "For the one who always has the radio on, Tivoli Audio's [Model One BT](gift:r754) is Henry Kloss's classic wooden table radio, with three simple knobs and a strong AM and FM tuner, plus Bluetooth so the grandkids can play them a new song from a phone. For the one who's always cold, Bearaby's [Cotton Napper](gift:r614) is a chunky knit weighted blanket made from 100 percent cotton. It comes in weights from 10 to 25 pounds, and for most grandparents the 10-pound size is the one to pick, since it's easy to lift and carry from the couch to the bed.",
      },
      { kind: "gifts", ids: ["r754", "r614"] },

      { kind: "h2", text: "For the one who watches the birds out the window" },
      {
        kind: "p",
        text: "Plenty of grandparents know every bird that visits the backyard by name, and these help them see even more.",
      },
      {
        kind: "p",
        text: "For the backyard birder who likes a gadget, Birdbuddy's [Nook Solar smart feeder](gift:r1284) has a solar roof and a 4K camera that photographs each visitor and names the species in a phone app, so they can text the grandkids a picture of every cardinal. It runs on home Wi-Fi, so set it up together on a visit. Uncommon Goods' [hanging hummingbird feeder](gift:r143) is the no-tech pick for a grandparent with a porch or patio, with three handblown glass carafes and a basket underneath for a flowering plant. And if they're just getting into birding, the Cornell Lab's [Joy of Birdwatching course](gift:r1024) is eight self-paced online lessons on finding and identifying the birds nearby, which they can come back to anytime.",
      },
      { kind: "gifts", ids: ["r1284", "r143", "r1024"] },

      { kind: "h2", text: "For the sports fan" },
      {
        kind: "p",
        text: "If they still talk about a game they saw decades ago, take them to another one.",
      },
      {
        kind: "p",
        text: "For the grandparent who never misses a game on TV, [StubHub tickets](gift:r1073) to see their team play make a great outing for the two of you, whatever the season. If they played catch with every grandkid in the backyard, a [personalized Louisville Slugger bat](gift:r1060) is engraved at the factory in Louisville with up to four lines, like their name and the grandkids' names, and it's made for display.",
      },
      { kind: "gifts", ids: ["r1073", "r1060"] },

      { kind: "h2", text: "Sentimental gifts the grandkids can make" },
      {
        kind: "p",
        text: "The homemade gifts cost almost nothing, and they're often the ones grandparents keep for years, on the fridge or in a drawer of keepsakes. Here are a few that don't take long:",
      },
      {
        kind: "list",
        items: [
          "A calendar made from the kids' drawings, so a new masterpiece goes up every month.",
          "A family tree drawn by the grandkids, with a photo or a doodle of each person on it.",
          "A little cookbook of Grandma's or Grandpa's best recipes, typed up by the older kids and illustrated by the younger ones.",
          "A handwritten letter or a card with a handprint, dated so it becomes a keepsake.",
        ],
      },

      { kind: "h2", text: "A few tips for shopping for grandparents" },
      {
        kind: "list",
        items: [
          "If it plugs in or uses an app, do the setup for them, either before you wrap it or together on a visit. Load the frame with photos, download the app, and write a few simple steps on a card so they can enjoy it right away.",
          "If you can't be there when they open it, set up a video call for that moment so you get to see their face.",
          "If Grandpa insists he doesn't need a thing, our guide to [gifts for men who say they don't need anything](/blog/gifts-for-men-who-say-they-dont-need-anything) has plenty more ideas.",
        ],
      },
    ],
    cta: "Have a grandparent with a hobby we didn't cover? Choose Grandparent in the quiz, add what they love, and see what fits.",
  },

  {
    slug: "introducing-giftswapper-secret-santa-generator",
    title: "Introducing GiftSwapper, our Secret Santa generator",
    metaTitle: "Introducing GiftSwapper, a Secret Santa generator",
    description:
      "Meet GiftSwapper, our Secret Santa and White Elephant generator. It pairs people who share interests and gives every giver gift ideas for their person.",
    related: ["secret-santa-gift-ideas", "white-elephant-gift-ideas", "introducing-giftpicker-2-0"],
    published: "2026-11-26",
    intro: [
      "Everything we do at GiftPicker starts with the idea that a good gift shows someone you were paying attention. When we looked at the holiday gift swap, we wanted to bring that same care to it, so we built something a little different. Today we're so excited to introduce [GiftSwapper](/gift-swap), the first Secret Santa and White Elephant generator built around what people love!",
      "The holidays are one of the few times of year when a whole family, friend group, or office stops to make each other feel loved and cared for. A gift swap is a big part of that, and we think it should bring people closer together. GiftSwapper pairs people who share interests whenever it can, and it gives every giver ideas for the person they drew.",
    ],
    body: [
      { kind: "h2", text: "How GiftSwapper got started" },
      {
        kind: "p",
        text: "GiftSwapper began about five years ago as a project some of our interns were working on. They had a big idea: a Secret Santa where the draw actually knows something about the people in it. Then life got busy, the holidays came and went, and the project sat unfinished for years.",
      },
      {
        kind: "p",
        text: "This fall, we decided it was finally time. After a couple of all-nighters and a lot of test swaps with our own family, GiftSwapper is ready for your group this holiday season.",
      },
      { kind: "h2", text: "Why we match people by what they love" },
      {
        kind: "p",
        text: "In most Secret Santa draws, you pull a name and then spend weeks wondering what that person is into. We think a swap feels better when you already have a way in. If you draw someone who also loves baking, hiking, or a good mystery novel, the gift turns into a small conversation between the two of you, and you'll probably have plenty to talk about when they open it.",
      },
      {
        kind: "p",
        text: "So before names are drawn, everyone answers a few quick, fun questions about what they love, plus anything they'd rather not get.",
      },
      {
        kind: "image",
        src: "/blog/img/introducing-giftswapper/questions.jpg",
        alt: "The GiftSwapper question screen asking What are you into, with interests like baking, mystery novels, and houseplants",
        width: 1270,
        height: 760,
      },
      {
        kind: "p",
        text: "GiftSwapper then pairs people who share interests, and the organizer can keep couples and roommates who already trade gifts from drawing each other. The pairs stay secret, so the surprise holds until swap day.",
      },
      {
        kind: "image",
        src: "/blog/img/introducing-giftswapper/pairs.jpg",
        alt: "A GiftSwapper match card: you're giving to Sam Rivera, and you both love cozy, meaningful gifts like mystery novels and loose-leaf tea",
        width: 1270,
        height: 760,
      },
      { kind: "h2", text: "Where the gift ideas come from" },
      {
        kind: "p",
        text: "Once names are drawn, every giver gets ideas for their person from the GiftPicker catalog, about 1,000 gifts from more than 800 brands that our team picked by hand, all within the group's budget. They're ranked by how well they fit, so the best match for your person is right at the top, and if none of them feel right, one tap opens GiftPicker with their answers already filled in.",
      },
      {
        kind: "image",
        src: "/blog/img/introducing-giftswapper/gift-ideas.jpg",
        alt: "GiftSwapper's gift ideas for Sam, ranked best first and all within the budget, like a tea steeping cup and a murder mystery puzzle",
        width: 1270,
        height: 760,
      },
      {
        kind: "p",
        text: "Gift ideas for work swaps stay office-friendly, and kids get ideas that fit their age, since a parent can add their little ones and answer for them.",
      },
      { kind: "h2", text: "Secret Santa or White Elephant" },
      {
        kind: "p",
        text: "In Secret Santa, each person draws one name and shops for them in secret. Your group can call it whatever feels like yours, like Hanukkah Harry, Mystery Moses, or Secret Gifter, and dress up the swap in a Christmas, Hanukkah, or wintry look.",
      },
      {
        kind: "p",
        text: "White Elephant is the one with the stealing! Everyone brings one wrapped gift, and players take turns opening a new one or swiping one that's already been opened. There are no pairs, so GiftSwapper shares what the group loves as anonymous totals and gives everyone ideas the whole room will want to take home. Our [white elephant guide](/blog/white-elephant-gift-ideas) has more on how the game works.",
      },
      { kind: "h2", text: "Bringing your group together" },
      {
        kind: "p",
        text: "Whether it's your family, your friends, or your team, we hope GiftSwapper makes this year's swap feel a little more personal. [Start a swap](/gift-swap), share the invite link in your group chat, and tell us how it goes! If you've already drawn a name, our [Secret Santa guide](/blog/secret-santa-gift-ideas) has more ideas for your person.",
      },
    ],
    cta: "Already drew a name? Tell the quiz about your person and the budget, and it will rank gifts from our catalog for you.",
  },

  {
    slug: "introducing-giftpicker-2-0",
    title: "Introducing GiftPicker 2.0",
    metaTitle: "Introducing GiftPicker 2.0, the free gift finder quiz",
    description:
      "GiftPicker began at Presently in 2021 and was #3 on Product Hunt. Version 2.0 is still free and simple, with more than 4x the hand-picked gifts.",
    related: ["secret-santa-gift-ideas", "hanukkah-gift-ideas", "how-much-to-spend-on-a-coworker-gift"],
    published: "2026-10-13",
    updated: "2026-11-23",
    intro: [
      "GiftPicker started in 2021 as a side project by a team of interns at [Presently](https://getpresently.com), a company that began as a group gifting platform and now shares gift ideas on its blog. The quiz was [#3 Product of the Day on Product Hunt](https://www.producthunt.com/products/giftpicker-by-presently/launches/giftpicker-by-presently) the day it launched.",
      "Years later, people are still using GiftPicker to figure out what to give, so in 2026 we relaunched it as GiftPicker 2.0. It's still free and still simple, and the catalog now holds more than four times the gifts we launched with.",
    ],
    body: [
      { kind: "h2", text: "More than 1,000 gifts, all chosen by our team" },
      {
        kind: "p",
        text: "Every gift in the catalog is picked by hand, from over 800 brands. For the friend who documents everything, there's Kodak's [Ektar H35N half-frame film camera](gift:r446), and for the coworker whose birthday snuck up on you, a [Milk Bar birthday cake](gift:r469) shipped right to the office. The pour-over devotee will love Fellow's [Stagg EKG Pro electric kettle](gift:r532), which heats the water to the exact degree they set.",
      },
      { kind: "gifts", ids: ["r446", "r469", "r532"] },
      {
        kind: "p",
        text: "Since the relaunch, we've kept adding interests as you asked for them. For the reader who's always between books, there's a [Book of the Month membership](gift:r615). The sports fan can hang a [blueprint print of their favorite ballpark](gift:r1071), and the plant lover gets a new plant every month from [The Sill's Houseplant of the Month Club](gift:r1075).",
      },
      { kind: "gifts", ids: ["r615", "r1071", "r1075"] },
      { kind: "h2", text: "What's new in the matching" },
      {
        kind: "p",
        text: "Every gift now gets a score from 0 to 100 against your answers, with the things they're into counting most. Your budget is a range instead of a single number, and you can choose from 25 interests and 11 occasions. If your occasion isn't on the list, like a farewell or a bar mitzvah, you can type it in.",
      },
      { kind: "h2", text: "Saving and sharing your list" },
      {
        kind: "p",
        text: "Tap the heart to save gifts as you go, then email the list to yourself. Share your results with a link, and when your sister opens it, she sees the same picks you do. Every gift also has its own page now, with more gifts like it underneath, and if your results feel thin, you can ask for more like them. We use those requests to decide what to add next.",
      },
      { kind: "h2", text: "Gift guides for the busy season" },
      {
        kind: "p",
        text: "We also started writing [gift guides](/blog) for the people who are hardest to shop for, with real examples from the catalog. The holiday ones are up now: [Secret Santa gifts](/blog/secret-santa-gift-ideas), [stocking stuffers for adults](/blog/stocking-stuffers-for-adults), [white elephant gifts](/blog/white-elephant-gift-ideas) that people will actually fight over, and [Hanukkah gifts for all eight nights](/blog/hanukkah-gift-ideas).",
      },
      { kind: "h2", text: "A few tips for the best picks" },
      {
        kind: "list",
        items: [
          "Pick the interests they'd bring up first, even if that's only one or two.",
          "Be honest about the top of your budget. A little room at the high end helps the best gifts show up.",
          "If the picks aren't quite right, change an answer and update them without starting over.",
        ],
      },
    ],
    cta: "Who's next on your list? Tell the quiz about them and see what it picks.",
  },
  {
    slug: "hanukkah-gift-ideas",
    title: "Hanukkah gifts for all eight nights",
    metaTitle: "Hanukkah gift ideas for all eight nights · GiftPicker",
    description:
      "Plan Hanukkah gifts for all eight nights, with small surprises for kids, treats for the table, Judaica that lasts, a night of giving, and planning tips.",
    related: ["holiday-gifts-for-kids-by-age", "gifts-for-mom-and-dad-from-morning-to-night", "last-minute-gifts-by-email"],
    published: "2026-11-19",
    hero: { src: "/blog/hero/hanukkah-gift-ideas", alt: "A mother and her young son setting up a brass menorah with orange candles" },
    intro: [
      "Hanukkah begins at sundown on Friday, December 4 this year! Every family celebrates a little differently, with traditions handed down over generations, from the latke recipe you swear by to how competitive the dreidel games get.",
      "In a lot of homes the presents are mostly for the kids, and they don't always come every night. However your family does it, here are ideas for everyone from the little ones to the family cook, plus a few tips for the week.",
    ],
    body: [
      { kind: "h2", text: "For the kids in the family" },
      {
        kind: "p",
        text: "Kids love having something to open after the candles are lit, so small, hands-on gifts are a great fit. For the kid who loves an art project, Super Smalls' [Hanukkah activity set](gift:r1169) comes with a ceramic menorah to paint, plus a booklet of trivia and jokes for all eight nights.",
      },
      {
        kind: "p",
        text: "The young builder can snap together LEGO's [3-in-1 retro camera](gift:r398) and rebuild it into a camcorder or a vintage TV. And for the bookworm, a Hanukkah picture book like Eric Kimmel's Hershel and the Hanukkah Goblins is a perfect story for after the candles.",
      },
      { kind: "gifts", ids: ["r1169", "r398"] },
      {
        kind: "p",
        text: "For bigger kids, our guide to [holiday gifts for kids](/blog/holiday-gifts-for-kids-by-age) is sorted by age, so you can fill the rest of the week.",
      },
      { kind: "h2", text: "For the family hosting the party" },
      {
        kind: "p",
        text: "Latkes and jelly doughnuts are fried in oil to remember the oil that lasted eight nights, so the table is already full, and a treat everyone can share fits right in.",
      },
      {
        kind: "p",
        text: "For the family that hosts every year, Zabar's [Hanukkah gift basket](gift:r1120) is packed with a mini menorah, candles, gelt, babka, rugelach, and blue and white cookies from the Upper West Side shop. For a smaller household, the [babka and rugelach crate](gift:r1121) adds a bag of Zabar's coffee and a mug for the morning after. And for the family that winds down after the candles with something warm, MarieBelle's [hot chocolate duo](gift:r808) brings two tins of thick hot chocolate in the brand's signature blue box.",
      },
      { kind: "gifts", ids: ["r1120", "r1121", "r808"] },
      { kind: "h2", text: "For the keeper of the latke recipe" },
      {
        kind: "p",
        text: "Every family has someone whose latkes everyone waits for all year. Help them save the recipe so it gets passed down.",
      },
      {
        kind: "p",
        text: "For the grandparent who cooks from memory, Uncommon Goods' [My Family Cookbook](gift:r358) has room for more than 80 recipes in the family's own handwriting. Or have their recipe etched into a [family recipe cutting board](gift:r116) in maple or cherry, for the cook who keeps it on the counter all year.",
      },
      { kind: "gifts", ids: ["r358", "r116"] },
      { kind: "h2", text: "For the newlyweds and new homeowners" },
      {
        kind: "p",
        text: "A menorah often gets passed down for years, so a beautiful one is a gift that becomes part of the family's own traditions.",
      },
      {
        kind: "p",
        text: "For the newlyweds celebrating their first Hanukkah together, Michael Aram's [pomegranate menorah](gift:r805) sets brass branches and golden pomegranates on a granite base, the kind of menorah they'll light for decades. For the friend who just moved into a new place, a box of colorful hand-dipped Hanukkah candles makes a lovely housewarming gift.",
      },
      { kind: "gifts", ids: ["r805"] },
      { kind: "h2", text: "For the family that gives back" },
      {
        kind: "p",
        text: "Giving tzedakah is a mitzvah, and many families set aside one Hanukkah night for it, which is a meaningful way to involve the kids. For the friend who loves choosing a cause, a [TisBest charity gift card](gift:r769) lets them pick the charity themselves, and you can always make a donation in someone's name instead. For the family that wants to give all year, Michael Aram's [Tree of Life tzedakah box](gift:r1201), which many families call a pushke, gives the family's spare coins a beautiful home.",
      },
      { kind: "gifts", ids: ["r769", "r1201"] },
      { kind: "h2", text: "Tips for planning the eight nights" },
      {
        kind: "list",
        items: [
          "If the kids get presents, decide before the first candle which nights they'll open them. A latke dinner, a dreidel tournament, or a night of giving can be the highlight of the others.",
          "Set one budget for the whole week, and decide early which night gets the biggest gift.",
          "Order soon, because Hanukkah starts December 4 this year and shipping slows down right after Thanksgiving.",
          "Nights one and eight are both Fridays this year. On Friday the menorah is lit before sundown, ahead of the Shabbat candles, so plan to gather earlier and use candles big enough to burn past nightfall.",
        ],
      },
    ],
    cta: "Shopping for someone specific this Hanukkah? Tell the quiz a little about them, and it will rank gifts from our catalog that fit.",
  },
  {
    slug: "secret-santa-gift-ideas",
    title: "Secret Santa gifts for coworkers, friends, and family",
    metaTitle: "Secret Santa gift ideas and tips · GiftPicker",
    description:
      "How to pick a Secret Santa gift they'll actually use, with ideas for coworkers, friends, and family at $25 and $50, plus tips for a smooth gift swap.",
    related: ["white-elephant-gift-ideas", "stocking-stuffers-for-adults", "how-much-to-spend-on-a-coworker-gift"],
    published: "2026-11-11",
    updated: "2026-11-18",
    hero: { src: "/blog/hero/secret-santa-gift-ideas", alt: "Coworkers in Santa hats trading wrapped presents in an office lounge" },
    intro: [
      "You drew a name! That's the fun part, and it's also when the questions start. What do they like? And what can you find for $25 that doesn't look like it came from the checkout aisle?",
      "Whether you drew a coworker you barely know or the aunt who has everything, here's how to choose, with examples from our catalog and ideas you can pick up anywhere. Most of them fit a $25 limit, and there's a section at the end for groups that go up to $50.",
      "If you know even one or two things they're into, you can get more ideas based on their interests [here](/quiz).",
    ],
    body: [
      { kind: "h2", text: "Gifts under $25 that suit almost anyone" },
      {
        kind: "p",
        text: "When you don't know much about the person you drew, pick something small and a little special that they can enjoy right away, like a treat or a small thing that makes their day easier. Skip anything with a size, a strong scent, or a slogan, since those depend on a taste you can't guess.",
      },
      {
        kind: "p",
        text: "For anyone with a sweet tooth, L.A. Burdick's [chocolate mice](gift:r417) are four hand-piped mice with ganache centers and silk ribbon tails, boxed and tied, and they get a smile from almost everyone. And for the one who's always lending out books, Knock Knock's [Personal Library Kit](gift:r983) comes with pockets, checkout cards, and a date stamp, so their favorite paperbacks finally come back.",
      },
      { kind: "gifts", ids: ["r417", "r983"] },

      { kind: "h2", text: "For a coworker you don't know well" },
      {
        kind: "p",
        text: "Think about their workday: a nicer desk, good coffee or tea, or something that makes a meeting-heavy week feel lighter. Keep it friendly without getting personal, so leave out clothing, skincare, and alcohol unless you know they'd love it.",
      },
      {
        kind: "p",
        text: "For the coworker who cares about fitness, or who's always the one scheduling a stretch break for the office, Chronicle Books' [Desk Yoga Deck](gift:r901) has 52 illustrated cards of chair stretches, standing stretches, and short breathing exercises that fit into a workday without a mat. For a coworker who loves a good laugh or likes to keep track of the days, a tear-off cartoon calendar like [The Far Side's 2027 Off-the-Wall Day-to-Day Calendar](gift:r1211) gives them a new Gary Larson cartoon every morning. And for the coworker who can't get through the day without three cups of coffee, the Onyx Coffee Lab [Blend Discovery Box](gift:r425) holds three small boxes of whole bean coffee, from dark to light roast. If they're more of a tea person, a tin of good loose-leaf tea works just as well, and so does a gift card to the café closest to your office, especially with a note about your favorite thing to order there.",
      },
      { kind: "gifts", ids: ["r901", "r1211", "r425"] },

      { kind: "h2", text: "For a friend" },
      {
        kind: "p",
        text: "With a friend, you can lean into what you already share, whether that's a running joke, a game night tradition, or a photo only the two of you would appreciate. If they laugh when they open it, you nailed it!",
      },
      {
        kind: "p",
        text: "For the friend who loves a little chaos at game night, [Exploding Kittens](gift:r977), illustrated by The Oatmeal, is a 15-minute card game about dodging the exploding kitten. For the friend you have the most embarrassing photos of, Shutterfly's [custom photo playing cards](gift:r992) put any picture you choose on the back of a full deck, and the sillier the photo, the better. They're printed to order, so give yourself a week or two. For the friend who asks a lot of questions, [What If?](gift:r1105) by xkcd creator Randall Munroe answers absurd ones with real science, and the 10th anniversary hardcover adds new illustrations.",
      },
      { kind: "gifts", ids: ["r977", "r992", "r1105"] },

      { kind: "h2", text: "For someone in your family" },
      {
        kind: "p",
        text: "Family Secret Santa usually means one gift for someone you've known forever, so think about your traditions. A holiday treat from another country or a record that plays every December can make a family member feel known, and families often set a slightly higher limit.",
      },
      {
        kind: "p",
        text: "For the relative who loves holiday sweets, the [turrón tasting box](gift:r975) from Torrons Vicens holds four bars of Spain's classic Christmas sweet, made in the town of Agramunt since 1775. And for the relative who still has a record player, [A Charlie Brown Christmas on vinyl](gift:r964) is the Vince Guaraldi Trio's 1965 soundtrack, cut from the original analog master tapes.",
      },
      { kind: "gifts", ids: ["r975", "r964"] },

      { kind: "h2", text: "When the limit is $50" },
      {
        kind: "p",
        text: "A bigger limit means you can choose something they'll keep for years, like a hardcover they'll leave out on the coffee table, a well-made piece for their desk, or a game that comes out at every get-together.",
      },
      {
        kind: "p",
        text: "For the friend who plans every trip around something strange to see, [Atlas Obscura](gift:r976) is a 480-page illustrated guide to hidden museums, natural oddities, and other unusual places around the world. For families or friend groups that love boisterous games, [Wavelength](gift:r852) has one player give a clue while everyone else turns a dial to find the target, and every round starts a friendly debate. And for the coworker who wears headphones all day, Oakywood's [solid wood headphone stand](gift:r502) gives them a proper place to hang them, handcrafted in Poland from oak or walnut.",
      },
      { kind: "gifts", ids: ["r976", "r852", "r502"] },

      { kind: "h2", text: "A few tips for a smooth Secret Santa" },
      {
        kind: "list",
        items: [
          "The organizer usually sets the price limit up front, and $25 is the most common at work. Aim to land at or just under it, since going well over can make everyone else feel their gift came up short. If nobody named a number, ask before you shop.",
          "Ask the organizer whether people shared a wish list or a few interests. Even one hint, like a love of tea or a new puppy, narrows things down fast!",
          "Include a gift receipt when you can, so they can swap a color or size without having to ask.",
          "Put the recipient's name on the tag and tuck in a short note signed from Your Secret Santa, since the note is often what people remember.",
          "If you're organizing, share the limit and the exchange date up front, and give everyone at least two weeks to shop. Our [GiftSwapper](/gift-swap) app can run the draw for you: everyone answers a few questions about what they love, people who share interests are paired in secret, and each giver gets gift ideas within the limit.",
        ],
      },
    ],
    cta: "Still stuck on the name you drew? Tell the quiz a little about them and your limit, and it will rank gifts from our catalog for you.",
  },

  {
    slug: "stocking-stuffers-for-adults",
    title: "Stocking stuffer ideas for adults",
    description:
      "What makes a good stocking stuffer for a grown-up, with ideas under $25 for cooks, tea and coffee lovers, game players, and anyone who loves a treat.",
    related: ["secret-santa-gift-ideas", "white-elephant-gift-ideas", "last-minute-amazon-gifts"],
    published: "2026-11-13",
    updated: "2026-11-18",
    hero: { src: "/blog/hero/stocking-stuffers-for-adults", alt: "Christmas stockings hanging over a glowing fireplace" },
    intro: [
      "Admit it, you check the toe first! For a lot of grown-ups, the stocking is the best part of the morning: it's full of small surprises, nobody expects too much, and there's always something to nibble on while the bigger presents get opened.",
      "The trick is picking small things your people will actually use, so nothing ends up in the junk drawer by New Year's. Here's how we think about it, with ideas for the different kinds of people on your list and examples from our catalog.",
    ],
    body: [
      { kind: "h2", text: "What makes a good stocking stuffer" },
      {
        kind: "p",
        text: "The best stocking stuffers are small, usually cost $10 to $25, and feel a little nicer than what someone would pick up for themselves. We like a simple recipe: one treat to eat, one thing to play or try, and one small luxury they'll keep using after the holidays, with a couple of little extras if your budget allows. Personal touches count too, so their favorite candy bar or a note tucked in the toe can easily become the thing they talk about all day.",
      },

      { kind: "h2", text: "For the one who's always in the kitchen" },
      {
        kind: "p",
        text: "If they cook, small upgrades to the things they reach for every day go a long way. Diaspora Co.'s [Spice Sampler](gift:r420) is an illustrated box of ten single-origin spices from small farms in India and Sri Lanka, and TRUFF's [black truffle hot sauce](gift:r1185) is a two-pack of their original sauce for the person who puts hot sauce on everything. For a baker, King Arthur Baking's [fresh sourdough starter](gift:r1191) is a live culture that keeps making loaves as long as they keep feeding it. Have it shipped a few days before Christmas, since it's happiest fed soon after it arrives.",
      },
      { kind: "gifts", ids: ["r420", "r1185", "r1191"] },

      { kind: "h2", text: "For the tea or coffee lover" },
      {
        kind: "p",
        text: "Tea and coffee people have their routines, so add a bit of fun or a new flavor to yours. OTOTO's [Baby Nessie tea infuser](gift:r1110) is a silicone Loch Ness monster that stands in the mug with her head above the water while the tea steeps, and it never fails to get a laugh. Tea Forté's [KATI steeping cup](gift:r651) brews loose tea in a double-walled ceramic tumbler, which is handy at a desk. For the coffee drinker, a bag of whole beans from a roaster they haven't tried yet is a nice surprise, and so is a small bag from the café they already love.",
      },
      { kind: "gifts", ids: ["r1110", "r651"] },

      { kind: "h2", text: "For the game night regular" },
      {
        kind: "p",
        text: "Card games make great stocking stuffers because they're small and usually get played the same day, often right after breakfast. theory11's [Red Monarch playing cards](gift:r382) come in a soft-touch box with gold foil, which makes an ordinary game of rummy feel a little fancier. [The Crew: Mission Deep Sea](gift:r383) is a cooperative card game with 32 missions the team has to win without talking, and [Sprawlopolis](gift:r384) is an 18-card city-building game that fits in a pocket.",
      },
      { kind: "gifts", ids: ["r382", "r383", "r384"] },

      { kind: "h2", text: "For the person who says they don't want anything" },
      {
        kind: "p",
        text: "Every family has one! For them, go for something with a bit of charm that they'd never think to buy. Casio's [vintage digital watch](gift:r980) is the retro silver design that has been in production for decades, with a battery that lasts about seven years. Dusen Dusen's [striped card holder](gift:r411) is a slim recycled leather wallet made for MoMA, a cheerful swap for the worn-out one in their pocket, and Yogasleep's [Rohm](gift:r999) is a palm-size white noise machine for the light sleeper who travels.",
      },
      { kind: "gifts", ids: ["r980", "r411", "r999"] },

      { kind: "h2", text: "For someone starting something new in January" },
      {
        kind: "p",
        text: "A stocking is a nice place to tuck the start of a new hobby or habit. [Fluent Forever](gift:r1189) is a popular guide to learning a new language, and DMC's [Learning Embroidery Kit](gift:r691) comes with a hoop, thread, and a video that teaches seven stitches. If they like to reflect, Meera Lee Patel's [Start Where You Are](gift:r900) is a guided journal filled with her paintings and open-ended prompts.",
      },
      { kind: "gifts", ids: ["r1189", "r691", "r900"] },

      { kind: "h2", text: "A few quiet minutes for themselves" },
      {
        kind: "p",
        text: "Some of the best stocking stuffers are an excuse to slow down. Twisted Tomboy's [shower steamers](gift:r895) fizz and release essential oils when the water hits them, and Shoyeido's [Kunro incense assortment](gift:r897) holds seven blends from a Kyoto incense house that has been making them since 1705. The [Zenergy Chime](gift:r981) from Woodstock Chimes is a small tuned bar on a wooden base that rings one long, clear tone when it's struck, a lovely way to start a morning stretch.",
      },
      { kind: "gifts", ids: ["r895", "r897", "r981"] },

      { kind: "h2", text: "A sweet treat for the toe" },
      {
        kind: "p",
        text: "Many families still put a clementine in the toe of the stocking, and it's a tradition worth keeping. Next to it, add a sweet that feels like a splurge. L.A. Burdick's [chocolate mice](gift:r417) come four to a box with silk ribbon tails, and Sugarfina's [Champagne Bears](gift:r650) are alcohol-free gummies flavored with Dom Pérignon champagne, packed in a champagne bottle. Runamok's [Sugarmaker's Cut maple syrup](gift:r421) comes in a 375 ml glass bottle that looks like a nice whiskey, and it makes Christmas morning pancakes feel special.",
      },
      { kind: "gifts", ids: ["r417", "r650", "r421"] },

      { kind: "h2", text: "How to fill a stocking without overthinking it" },
      {
        kind: "list",
        items: [
          "Set a rough budget for each stocking, so everyone in the family ends up with about the same amount. Three or four of the ideas above make a generous stocking for $50 to $75.",
          "Put the heaviest item at the bottom and a treat at the top, so the first thing they pull out makes them smile.",
          "Wrap the small things in tissue paper, so unpacking takes a little longer and each item feels like its own present.",
        ],
      },
    ],
    cta: "Filling a few stockings this year? Tell the quiz who each one is for and what they love, and it will rank gifts from our catalog.",
  },

  {
    slug: "white-elephant-gift-ideas",
    title: "White elephant gift ideas everyone will want to steal",
    metaTitle: "White elephant gift ideas and tips · GiftPicker",
    description:
      "How to bring a white elephant gift that gets stolen, with games, shareable treats, and cozy picks under $25 and $50, plus the basic rules of the game.",
    related: ["secret-santa-gift-ideas", "stocking-stuffers-for-adults", "how-much-to-spend-on-a-coworker-gift"],
    published: "2026-11-15",
    updated: "2026-11-18",
    hero: { src: "/blog/hero/white-elephant-gift-ideas", alt: "Friends in holiday sweaters laughing on a couch with their presents" },
    intro: [
      "A white elephant exchange plays out like a friendly heist, with every wrapped box up for grabs until the very last turn. Everyone brings one gift, players take turns opening a new one or stealing one that's already been opened, and by the end someone is guarding a popcorn maker with their life.",
      "Since you don't know who will go home with your gift, the goal is something almost anyone would be happy to take. Here's how to choose one, with ideas at the most common price limits. If your group is new to the game, the rules are at the bottom.",
    ],
    body: [
      { kind: "h2", text: "What makes a white elephant gift get stolen" },
      {
        kind: "p",
        text: "The gifts that get stolen are the ones the whole room wants. Before you buy, check yours against these five things:",
      },
      {
        kind: "list",
        ordered: true,
        items: [
          "Everyone can enjoy it together, like a party game the group could play that same night.",
          "It's easy to share, like a treat that gets passed around the room.",
          "It's something people want but rarely buy for themselves, like a cozy wearable blanket or a really good water bottle.",
          "It suits almost anyone, whatever their age or taste, since you won't know who takes it home.",
          "It gets a reaction the moment it's unwrapped, so the players who go next can see it's worth stealing.",
        ],
      },
      {
        kind: "p",
        text: "It also helps to skip clothing sizes, perfume, and anything that only suits a very particular taste. Gag gifts get a big laugh when they're opened, but nobody fights to take one home, so if you love a joke, wrap something good in funny paper.",
      },

      { kind: "h2", text: "White elephant gifts under $25" },
      {
        kind: "p",
        text: "At a $20 or $25 limit, look for something with a bit of personality that people will want to show off. [Exploding Kittens](gift:r977) is a fast, silly card game for 2 to 5 players that's easy to picture playing with the people in the room. OTOTO's [Baby Nessie tea infuser](gift:r1110) is a little Loch Ness monster that stands in your mug while the tea steeps, and it always gets a laugh when it's unwrapped. And for whoever loves a lazy weekend breakfast, the [Peanuts edition of Dash's mini waffle maker](gift:r1208) presses Snoopy and Woodstock into every waffle.",
      },
      { kind: "gifts", ids: ["r977", "r1110", "r1208"] },

      { kind: "h2", text: "Games the whole party will fight over" },
      {
        kind: "p",
        text: "Party games are a white elephant favorite, since everyone can picture the next game night. In [Hitster](gift:r877), players scan a card with a phone to hear a song from the last hundred years, then place it on a timeline by the year it came out. [Dixit](gift:r853) is a storytelling game for 3 to 8 players built on dreamlike illustrated cards and clever clues, and [That's Dope](gift:r351) has the group guessing who voted Dope or Nope on silly, debatable topics.",
      },
      { kind: "gifts", ids: ["r877", "r853", "r351"] },

      { kind: "h2", text: "Treats everyone can share" },
      {
        kind: "p",
        text: "A gift that turns into a snack for the room is always popular. The [Whirley Pop stovetop popcorn maker](gift:r284) has a hand crank that keeps the kernels moving as it pops up to six quarts, so nothing burns, and it's the gift people circle back to steal at a party at someone's home. Sugar Plum's [nostalgic chocolate bars](gift:r340) come six to a pack in flavors like Pancakes & Syrup and Milk & Cookies, which makes them easy to pass around the office. For the person who loves heat, Fly By Jing's [chili crisp bundle](gift:r1186) has four jars to spoon over noodles, eggs, and even pizza.",
      },
      { kind: "gifts", ids: ["r284", "r340", "r1186"] },

      { kind: "h2", text: "Cozy and useful picks around $50" },
      {
        kind: "p",
        text: "At a higher limit, the most-stolen gifts tend to be things people want but rarely buy for themselves. [The Comfy](gift:r938) is the oversized wearable blanket with a sherpa lining and a deep hood, and whoever ends up with it will probably wear it for the rest of the party. Owala's [FreeSip bottle](gift:r529) lets you sip through a built-in straw or drink straight from the spout, and JBL's [Go 5 speaker](gift:r1041) is a palm-sized, waterproof Bluetooth speaker that plays for up to 10 hours.",
      },
      { kind: "gifts", ids: ["r938", "r529", "r1041"] },

      { kind: "h2", text: "How white elephant works" },
      {
        kind: "p",
        text: "If your group is new to the game, here's the most common version. Everyone brings one wrapped gift at the agreed limit and draws a number to set the order.",
      },
      {
        kind: "list",
        items: [
          "Player one opens any gift from the pile.",
          "Each player after that either opens a new gift or steals one that's already been opened. Anyone whose gift is stolen chooses again, either opening a new gift or stealing a different one, though they can't take back the gift that was just taken from them.",
          "Most groups let a gift be stolen three times before it's locked with its owner.",
          "Once the last gift is opened, player one gets a final chance to swap with anyone.",
        ],
      },
      {
        kind: "p",
        text: "If you're organizing, our [GiftSwapper](/gift-swap) app can collect what the group loves ahead of time and send everyone gift ideas within the limit, so the pile is full of things people want to steal.",
      },
    ],
    cta: "Need a gift for someone specific after the party? Tell the quiz about them, and it will rank gifts from our catalog.",
  },

  {
    slug: "baby-shower-gifts-for-a-coworker",
    title: "Baby shower gifts for a coworker, at every budget",
    metaTitle: "Baby shower gifts for a coworker · GiftPicker",
    description:
      "Baby shower gifts for a coworker at every budget, from a sweet little gift from you to a big one from the whole team, plus office baby shower ideas.",
    related: ["how-much-to-spend-on-a-coworker-gift", "holiday-gifts-for-kids-by-age", "how-to-choose-a-gift-by-love-language"],
    published: "2026-10-25",
    intro: [
      "A coworker with a baby on the way is one of the happiest things an office gets to celebrate! Picking the gift takes a little more thought, though. New parents are about to be short on sleep, time, and free hands, so the best gifts are the ones they reach for again and again.",
      "Here are gifts at every budget, from a sweet little something you can give on your own to a bigger gift the whole team can go in on, plus a few ideas for throwing the shower itself.",
    ],
    body: [
      { kind: "h2", text: "How much to spend" },
      {
        kind: "p",
        text: "Check the registry first. The host can usually share the link, or you can search the parent's name on Babylist, Amazon, or Target. If you're shopping off the registry, $25 to $50 is plenty from you alone, $50 to $150 works for a few coworkers together, and $150 and up covers one of the bigger registry items from the whole team. If you're collecting, suggest an amount per person and let everyone know they can give whatever works for them.",
      },

      { kind: "h2", text: "Go in on one gift together" },
      {
        kind: "p",
        text: "Small shower gifts have a way of doubling up. Between coworkers, friends, and family, new parents can end up with three copies of the same board book and a mountain of tiny outfits, while the carrier or the diaper subscription they registered for goes unbought. When eight or ten coworkers each chip in $15 or $20, the team can give one gift the parents will use every single day. Everyone still signs the card, and nobody has to guess what's already in the nursery.",
      },
      {
        kind: "p",
        text: "Want to give something of your own too? A small gift from a work friend is always a sweet touch, and the picks under $50 below are easy to bring along.",
      },

      { kind: "h2", text: "Little gifts under $50" },
      {
        kind: "p",
        text: "Start the baby's bookshelf early! The [Hello, World! board books](gift:r821) introduce birds, bugs, dinosaurs, and the solar system with bright art and simple first facts, and the [Goodnight Little Me personalized book](gift:r736) puts the baby's name right on the cover and all through a bedtime story. Just make sure the parents have shared the name, and leave a little time for printing. A picture book you loved as a kid, with a note inside about why, is a sweet choice too.",
      },
      { kind: "gifts", ids: ["r821", "r736"] },
      {
        kind: "p",
        text: "Sophie la Girafe's [teether](gift:r292) has been a first-toy favorite since 1961, and babies love that she squeaks. Crate & Kids' [Monthly Milestone Mat](gift:r196) sets the scene for the month-by-month photos most new parents love to take, and a [Shoott gift card](gift:r828) puts credit toward a family photo session with a local photographer once the little one arrives.",
      },
      { kind: "gifts", ids: ["r292", "r196", "r828"] },

      { kind: "h2", text: "Everyday essentials from a few coworkers" },
      {
        kind: "p",
        text: "With a few people chipping in ($50 to $150), you can cover the gear parents use every day. Solly Baby's [Wrap Carrier](gift:r554) keeps a newborn snuggled close while leaving the parent's hands free for a cup of coffee. Hatch's [sound machine and night light](gift:r250) plays white noise and glows softly for 3 a.m. feedings, then works as a time-to-rise clock in the toddler years. Savor's [Baby Deluxe Keepsake Box](gift:r611) gives every first card and hospital bracelet a labeled spot, from birth to age four, and Babo Botanicals' [Sensitive Baby Care Essentials set](gift:r1173) covers bath time and diaper changes with four fragrance-free basics in a reusable pouch.",
      },
      { kind: "gifts", ids: ["r554", "r250", "r611", "r1173"] },
      {
        kind: "p",
        text: "Cooking is usually the first thing to go once a newborn comes home, which makes meals one of the most welcome gifts there is. An [Uber Eats gift card](gift:r135) covers takeout on the nights nobody has time to cook, and an [Instacart gift card](gift:r768) brings the groceries to the door, often the same day. From a bigger group, Goldbelly's [restaurant food box subscription](gift:r1091) sends a box of famous dishes from restaurants and bakeries around the country each month, like pizza, barbecue, or pie, with enough to feed four.",
      },
      { kind: "gifts", ids: ["r135", "r768", "r1091"] },

      { kind: "h2", text: "Big gifts from the whole team" },
      {
        kind: "p",
        text: "When the whole office goes in together ($150 and up), you can give something that keeps on helping for months. Coterie's [diaper and wipes gift subscription](gift:r595) arrives every month for 2 to 12 months, and the parents pick the size when they redeem it, so it always fits. Upon a Box's [Baby Book Library](gift:r39) fills the nursery shelf with classic and bestselling board books for story time. Lovevery's [Play Gym](gift:r237) gives a newborn something to look at, bat at, and finally grab during tummy time, with new pieces for each stage of the first year, and Indi's [diaper backpack](gift:r147) looks like an everyday backpack while holding everything a parent needs to get out the door with a baby.",
      },
      { kind: "gifts", ids: ["r595", "r39", "r237", "r147"] },

      { kind: "h2", text: "A little something for the parents" },
      {
        kind: "p",
        text: "Parents need some looking after too! A [ResortPass gift card](gift:r1005) books a pool day or a spa treatment at more than 2,700 hotels and spas, for whenever a new parent is ready for a few hours to themselves. A year of [Calm](gift:r601) brings sleep stories and short meditations for the nights when sleep is in short supply. And for after the baby arrives, if the team knows them well, RENPHO's [shiatsu foot massager](gift:r372) treats tired feet to a deep-kneading massage with heat, right from the couch.",
      },
      { kind: "gifts", ids: ["r1005", "r601", "r372"] },
      {
        kind: "p",
        text: "And you really can't go wrong with cash or a gift card. A Target or Amazon card lets the parents fill in whatever is still missing from the registry, and a little cash from the whole team can go straight into the baby's savings account.",
      },

      { kind: "h2", text: "Office baby shower ideas" },
      {
        kind: "list",
        items: [
          "Ask the parent-to-be first. Some people would rather skip a party at work, and a card with a group gift is a lovely alternative.",
          "Plan it a few weeks before their leave starts, when they still feel up for a celebration. Lunch or an afternoon break in a conference room works well.",
          "Keep it short: half an hour with cake and a card is plenty.",
          "Pass a card around, and invite remote teammates to sign a digital card or join by video.",
          "Think ahead to after the baby arrives. A meal delivery gift card, or a meal train the team signs up for, is a big help in those first weeks at home.",
        ],
      },

      { kind: "h2", text: "Giving in the baby's honor" },
      {
        kind: "p",
        text: "If the parents would rather not receive more things, the team can give back in the baby's honor (check with them first). A [TisBest Charity Gift Card](gift:r769) lets them choose from about 1.8 million US charities, including March of Dimes and Every Mother Counts, which work for healthy pregnancies and safe births. Send it with a card the whole team signs.",
      },
      { kind: "gifts", ids: ["r769"] },
    ],
    cta: "Shopping for a different coworker or occasion? Tell the quiz who it's for and your budget, and it will pick gifts from our catalog for you.",
  },

  {
    slug: "holiday-gifts-for-kids-by-age",
    title: "Holiday gifts for kids, from toddlers to teens",
    metaTitle: "Holiday gifts for kids by age · GiftPicker",
    description:
      "Holiday gifts for kids from toddlers to teens, sorted by age: toys, books, craft kits, games, and gear they keep using. Most work for fall birthdays too.",
    related: ["gifts-for-your-brother-or-sister", "baby-shower-gifts-for-a-coworker", "last-minute-amazon-gifts"],
    published: "2026-11-05",
    intro: [
      "There's nothing quite like watching a kid tear into a gift they love! The best ones keep that excitement going long after the wrapping paper is gone, and they spark creativity, imagination, and curiosity along the way.",
      "We sorted our favorites by age, from babies to teens, and picked each one for how well it fits that age and how long it holds up. Most work just as well for a fall birthday, and the bigger ones make great group gifts, so the whole family can go in on one really good present.",
    ],
    body: [
      { kind: "h2", text: "A few tips before you shop" },
      {
        kind: "list",
        items: [
          "Go by the age on the box, since a gift that's too advanced usually ends up on a shelf.",
          "Check with the parents about space and noise. A drum set is a big commitment in a small apartment!",
          "Twins and close siblings can share a big gift like a building set, but each will want something of their own to open too.",
          "Order by early December. Popular toys sell out, and deliveries slow down in the last weeks before the holidays.",
        ],
      },

      { kind: "h2", text: "Babies and toddlers, under 3" },
      {
        kind: "p",
        text: "Little ones learn with their hands and bodies, so look for toys they can climb, push, and bang on. Lovevery's [Play Kits](gift:r550) are Montessori-inspired boxes of toys, each designed for a child's exact stage of development. You can prepay one to three kits, and each one is matched to the child's age when the parents activate it, so new toys keep arriving as they grow.",
      },
      {
        kind: "p",
        text: "Hape's [Pound & Tap Bench](gift:r824) sends balls rolling over xylophone keys with every whack of the hammer, and the xylophone slides out to play on its own. HABA's [First Orchard](gift:r716) is a first board game for ages 2 and up, where everyone works together to pick the chunky wooden fruit before the raven gets there.",
      },
      { kind: "gifts", ids: ["r550", "r824", "r716"] },

      { kind: "h2", text: "Ages 3 to 5" },
      {
        kind: "p",
        text: "Still wondering whether they'll grow up to be a chef, a shopkeeper, or the world's best ice cream scooper? Melissa & Doug's [Scoop and Serve Ice Cream Counter](gift:r907) lets them try all three, with eight scoops, toppings, cones, and play money, and the counter stores every piece when the shop closes for the day. Pretend play like this is how preschoolers practice talking, sharing, and solving problems.",
      },
      {
        kind: "p",
        text: "A [Magna-Tiles Classic 32-Piece Set](gift:r551) snaps together into towers, houses, and ramps, and the translucent tiles glow when the sun shines through them. For quiet time, the [Toniebox 2](gift:r549) plays songs and stories when a child sets a character figure on top, with no screen in sight, and it comes with one figure to get them started.",
      },
      { kind: "gifts", ids: ["r907", "r551", "r549"] },

      { kind: "h2", text: "Ages 6 to 8" },
      {
        kind: "p",
        text: "Kids this age love building something big enough to climb inside, and Tubelox's [Deluxe 220-Piece Set](gift:r1170) is a STEM building set of big plastic tubes and connectors that snap into race cars, forts, and whatever else they dream up, and at this size it's a great one for grandparents and relatives to go in on together. Elenco's [Snap Circuits Beginner kit](gift:r717), for ages 5 to 9, builds more than 20 working circuits, from a spinning fan to flashing lights, and Makedo's [cardboard construction kit](gift:r795), for ages 5 and up, turns delivery boxes into forts, costumes, and cars with kid-safe saws and 120 reusable screws.",
      },
      { kind: "gifts", ids: ["r1170", "r717", "r795"] },
      {
        kind: "p",
        text: "For family game night, [Ticket to Ride: First Journey](gift:r784) is the kids' version of the classic train game for ages 6 and up, and a round takes just 15 to 30 minutes. The [Dog Man box set](gift:r1162) collects the first six of Dav Pilkey's graphic novels, a favorite even with kids who don't usually pick up a book. And to get them outside, Razor's [A Kick Scooter](gift:r1153) folds flat to carry and suits riders 5 and up (add a helmet if they don't have one yet).",
      },
      { kind: "gifts", ids: ["r784", "r1162", "r1153"] },

      { kind: "h2", text: "Ages 9 to 12" },
      {
        kind: "p",
        text: "Older kids are ready for real tools and real projects, and there's nothing like the pride of making something themselves. National Geographic's [Kids' Pottery Wheel Kit](gift:r798), for ages 8 and up, comes with a plug-in wheel, air-dry clay, sculpting tools, and paints, so they can shape cups and bowls and paint them once they dry, no kiln needed. Thames & Kosmos's [Chem C1000](gift:r725), for ages 10 and up, guides 125 experiments, from invisible ink to splitting water into hydrogen and oxygen, and Sphero's [Mini coding robot](gift:r787), for ages 8 and up, is a robot the size of a ping-pong ball that they drive from a phone or tablet and learn to program with the free app.",
      },
      { kind: "gifts", ids: ["r798", "r725", "r787"] },
      {
        kind: "p",
        text: "For bookworms, [The Wild Robot boxed set](gift:r1163) holds all three books about a robot who learns to survive on a wild island, and the [illustrated edition of Harry Potter and the Sorcerer's Stone](gift:r1164) has more than 100 full-color pictures by Jim Kay. Doodlers and painters will love Faber-Castell's [Young Artist Essentials set](gift:r800), a wooden case of colored and watercolor pencils, oil pastels, markers, and paper. And Camp Snap's [screen-free camera](gift:r454) has six built-in film-style filters, so every photo is a surprise until it's downloaded.",
      },
      { kind: "gifts", ids: ["r1163", "r1164", "r800", "r454"] },

      { kind: "h2", text: "Teens, 13 to 17" },
      {
        kind: "p",
        text: "Teenagers can be tricky to shop for, so start with a hobby they already love or a skill they've been wanting to learn. Not sure what that is? Ask a parent. Fujifilm's [Instax Mini 13](gift:r148) prints credit-card-size photos in about five seconds, the kind that end up taped to a mirror or a locker. Learning an instrument is a great way to spend some time away from screens, and Yamaha's [GigMaker Deluxe pack](gift:r1171) has everything a new guitarist needs: a full-size acoustic guitar, a gig bag, a clip-on tuner, a strap, and picks. If they already play electric, Positive Grid's [Spark GO](gift:r756) is a palm-size practice amp whose app shows the chords to the songs they want to learn.",
      },
      { kind: "gifts", ids: ["r148", "r1171", "r756"] },
      {
        kind: "p",
        text: "Penny's original [22-inch board](gift:r1156) is a plastic cruiser small enough to fit in a backpack. And speaking of backpacks, Fjällräven's [Kånken](gift:r1159) has carried books and lunches since 1978, with a full zip opening, two side pockets, and 38 colors to choose from. And for a group of friends, the [Dungeons & Dragons Starter Set](gift:r856) is made so first-timers can start their adventure the same night.",
      },
      { kind: "gifts", ids: ["r1156", "r1159", "r856"] },

      { kind: "h2", text: "Advent calendars and Hanukkah gifts" },
      {
        kind: "p",
        text: "An advent calendar gives them something to open every morning in December. LEGO's [City Advent Calendar](gift:r802) hides 24 small builds behind numbered doors, and the box folds out into Santa's workshop. Melissa & Doug's [wooden advent calendar](gift:r1167) is a tree with 24 magnetic ornaments that comes out again every year, and the [Where's Waldo? Advent Calendar](gift:r1168) holds a tiny search-and-find book for each day.",
      },
      {
        kind: "p",
        text: "With eight nights of Hanukkah, many families give a small gift on most nights and one bigger gift on another. Smaller picks from this guide, like the Snap Circuits kit or a book from one of the boxed sets, make easy single-night gifts. For the holiday itself, Super Smalls' [activity set](gift:r1169) lets kids paint their own ceramic menorah, which holds real candles once it's finished, and comes with a booklet of trivia and jokes for all eight nights.",
      },
      { kind: "gifts", ids: ["r802", "r1167", "r1168", "r1169"] },

      { kind: "h2", text: "Gifts that give back" },
      {
        kind: "p",
        text: "The holidays are a great time to show kids how much fun giving back can be, and they get even more into it when they choose the cause. World Wildlife Fund's [polar bear adoption kit](gift:r812) is a donation to WWF's conservation work that comes with a plush polar bear and an adoption certificate. You can also donate together to a charity they pick, like Make-A-Wish, which grants wishes to children with critical illnesses, Oceana for a kid who loves the ocean, or a toy drive in your town.",
      },
      { kind: "gifts", ids: ["r812"] },
    ],
    cta: "Shopping for one child in particular? Tell the quiz their age, what they're into, and your budget, and it will pick gifts from our catalog for you.",
  },

  {
    slug: "how-to-choose-a-gift-by-love-language",
    title: "How to choose a gift by love language",
    description:
      "Learn the everyday clues that show which love language someone speaks, then find gift ideas for quality time, words, acts of service, touch, and gifts.",
    related: ["just-because-gifts-for-your-partner", "gifts-for-mom-and-dad-from-morning-to-night", "gifts-for-men-who-say-they-dont-need-anything"],
    published: "2026-10-08",
    updated: "2026-10-19",
    intro: [
      "The idea of love languages comes from author Gary Chapman, who described five ways people tend to give and receive affection: quality time, words of affirmation, acts of service, physical touch, and receiving gifts. Most people respond to all five to some degree, though one or two usually matter more than the rest.",
      "That makes the idea useful when you are choosing a present. A gift that matches how someone feels cared for tends to land well, even when it costs less than something picked at random. The hard part is working out which language your person speaks, so this guide starts there before it gets to the gifts.",
    ],
    body: [
      { kind: "h2", text: "Which love language do they speak?" },
      {
        kind: "p",
        text: "People often express love in the way they hope to receive it, so pay attention to what they do for you and for the people around them. A few patterns to look for:",
      },
      {
        kind: "list",
        items: [
          "Quality time: they plan outings, protect phone-free evenings, and get quiet when plans fall through.",
          "Words of affirmation: they write long cards, send kind texts out of nowhere, and remember exactly what you said.",
          "Acts of service: they fix things without being asked, and they light up when someone takes a chore off their plate.",
          "Physical touch: they hug hello, sit close on the couch, and reach for your hand in a crowd.",
          "Receiving gifts: they keep ticket stubs and notes, give small presents often, and remember who gave them what.",
        ],
      },
      {
        kind: "p",
        text: "Their complaints are another clue. Someone who says the two of you never go anywhere is telling you something different from someone who says they handle everything around the house.",
      },

      { kind: "h2", text: "For quality time: something to do together" },
      {
        kind: "p",
        text: "For someone who values quality time, choose a gift that puts the two of you in the same room with your phones away, ideally more than once.",
      },
      {
        kind: "p",
        text: "[Couples Edition: 50 Scratch-Off Date Adventures](gift:r15) is a hardcover book of 50 dates hidden under scratch-off panels, with space on each page for a photo and a note, so it slowly becomes a record of your time together. A [private introductory dance lesson](gift:r1018) at a Fred Astaire studio covers 45 minutes of instruction for two, with a plan for styles like ballroom, swing, or salsa; it is for new students, so check for a studio nearby first. For evenings at home, [Sky Team](gift:r508) is a cooperative board game for exactly two players, in which a pilot and copilot work together to land a plane. It won the Spiel des Jahres in 2024.",
      },
      { kind: "gifts", ids: ["r15", "r1018", "r508"] },

      { kind: "h2", text: "For words of affirmation: something that says it in writing" },
      {
        kind: "p",
        text: "People who value words tend to reread what you write, so the best gifts give your words a lasting form. You don't need to be a poet, since specific memories usually mean more than polished phrasing.",
      },
      {
        kind: "p",
        text: "The simplest version costs nothing: a handwritten note. Pick three or four moments you love from your time together, write a few lines about each, and sign it by hand. A custom playlist works the same way. Choose songs whose lyrics say what you would like to tell them, put them in an order that tells a little story, and give the playlist a name only the two of you will understand.",
      },
      {
        kind: "p",
        text: "[Letters to My Love](gift:r891) is a keepsake book of 12 prompted letters that you write now, seal, and date for opening on a future anniversary or milestone. If you would like help with the melody, singer-songwriter David Morgan turns the stories you send him into a [made-to-order personalized song](gift:r705), delivered as an MP3 with the lyrics. For something lighter, [custom message shortbread cookies](gift:r735) arrive as a box of 24, each stamped with up to three short lines you choose.",
      },
      { kind: "gifts", ids: ["r891", "r705", "r735"] },

      { kind: "h2", text: "For acts of service: something that takes a job off their list" },
      {
        kind: "p",
        text: "People who speak this language feel cared for when life gets easier. The most direct version of the gift is doing a job yourself, and a well-chosen object can keep helping long after the gesture.",
      },
      {
        kind: "p",
        text: "A homemade coupon book is the classic way to do the job yourself. Fill a small notebook or a stack of cards with offers they can redeem whenever they like, such as a Saturday of errands run for them, a dinner cooked start to finish, or a day of pampering while you handle everything else. Each coupon hands them a few hours away from the to-do list, on a day they get to choose.",
      },
      {
        kind: "p",
        text: "A [Roomba robot vacuum](gift:r256) maps the house and empties its own bin for up to 60 days, which removes one weekly chore for good (my mom still says this is the best gift we ever bought her). An [Instacart gift card](gift:r768) covers groceries, delivery fees, and tips, and it pairs well with an offer to do the ordering yourself. If they are the one who keeps the household schedule in their head, the [Skylight Calendar 2](gift:r953) brings everyone's Google, Outlook, and Apple calendars onto one 15-inch touchscreen, with chore lists built in.",
      },
      { kind: "gifts", ids: ["r256", "r768", "r953"] },

      { kind: "h2", text: "For physical touch: something that feels good to hold" },
      {
        kind: "p",
        text: "This group responds to comfort they can feel. Look for warmth, weight, softness, or pressure, and think about where they carry their stress.",
      },
      {
        kind: "p",
        text: "A weighted blanket is about as close to a hug as a gift can get. The [Gravity Weighted Blanket](gift:r139) spreads its weight evenly across the body for that settled, held feeling, on the couch or in bed.",
      },
      {
        kind: "p",
        text: "The [RENPHO Shiatsu Foot Massager](gift:r372) kneads with heat and runs from a remote, which suits someone who is on their feet all day. For a stiff lower back after long drives or desk days, the [Hyperice Venom 2](gift:r958) wraps around the waist with three heat levels and three vibration patterns, and it runs cordless for about three hours. [The Comfy](gift:r938) is an oversized wearable blanket with a sherpa lining, a deep hood, and a front pocket, made for couch nights and cold mornings.",
      },
      { kind: "gifts", ids: ["r139", "r372", "r958", "r938"] },

      { kind: "h2", text: "For receiving gifts: something chosen with care" },
      {
        kind: "p",
        text: "People who love receiving gifts value the evidence that you were paying attention. For them, the story of why you picked something is a big part of the present.",
      },
      {
        kind: "p",
        text: "A [custom star map print](gift:r944) shows the sky over a chosen place and date, such as the night you met, along with a message of your own. The [solid walnut musical keepsake](gift:r706) is a palm-sized wind-up box that plays one tune you choose from hundreds. For someone who loves finding a package on the doorstep, a [Book of the Month membership](gift:r615) lets them pick a new hardcover or audiobook each month, so a new one keeps arriving after the occasion is over.",
      },
      {
        kind: "p",
        text: "Jewelry can carry a message too. Little Words Project's [custom word bracelet](gift:r929) spells out any word or name you choose in handmade beads, so you can pick one that means something to the two of you. And if they love to browse, a gift card to their favorite store, like Sephora for the beauty lover, turns into a small shopping spree they get to plan themselves.",
      },
      { kind: "gifts", ids: ["r944", "r706", "r615", "r929"] },

      { kind: "h2", text: "When they speak two languages" },
      {
        kind: "p",
        text: "Many people have a clear first language and a close second, and a gift that covers both is often the one they remember. A [mini paella kit](gift:r760) that you cook together counts as quality time and an act of service at once, and a [private chef dinner for two](gift:r831) does the same at a bigger budget: the chef shops, cooks, serves, and cleans up while the two of you enjoy the evening. A star map with a long handwritten note on the back speaks to words of affirmation as well as receiving gifts. A foot massager is about physical touch, and planning a slow evening at home around it adds quality time.",
      },
      { kind: "gifts", ids: ["r760", "r831"] },
      {
        kind: "p",
        text: "If you are still unsure, ask a question that doesn't give the gift away, such as what made them feel most appreciated this year. The answer usually points to one of the five.",
      },
    ],
    cta: "Know who you're shopping for but not what to get? Tell the quiz about them, and it will rank gifts from our catalog for you.",
  },

  {
    slug: "gifts-for-men-who-say-they-dont-need-anything",
    title: "Gifts for the man who says he doesn't need anything",
    description:
      "Four ways to shop for a man who already owns what he needs: an experience, an everyday upgrade, something he'll use up, or a new hobby.",
    metaTitle: "Gifts for men who say they need nothing · GiftPicker",
    related: ["gifts-for-mom-and-dad-from-morning-to-night", "just-because-gifts-for-your-partner", "gifts-for-grandparents"],
    published: "2026-07-08",
    updated: REVISED,
    intro: [
      "Ask some men what they want and the answer never changes: nothing, really. Sometimes that is modesty, and sometimes it is true in a narrow sense, because he already owns a wallet, a watch, and more gadgets than he uses. Either way, it leaves you guessing.",
      "It helps to stop hunting for a missing object. The approaches below work for a partner, a dad, a brother, or a friend, and each one gets around the problem of buying something he already has.",
    ],
    body: [
      { kind: "h2", text: "Give him an experience" },
      {
        kind: "p",
        text: "A man who has everything he needs can still collect stories. An experience leaves nothing to store, and a good one gives him something to talk about for years.",
      },
      {
        kind: "p",
        text: "An [Xtreme Xperience gift card](gift:r832) goes toward driving a supercar on a real racetrack, from a Lamborghini or Ferrari to a Porsche GT3, with a professional coach in the passenger seat. Events run at more than 40 tracks across the US, so check the schedule near him first. If he follows a team, [tickets to their game](gift:r1073) are easy to find by team and date on StubHub, and the seat details fit neatly in a card. For someone curious about golf, an [intro lesson at Five Iron Golf](gift:r1053), an indoor golf club in 26 US cities, covers grip, stance, and ball position on a Trackman simulator, with video of his swing. For a film buff, a backyard movie night counts too, and the [Kodak Luma 75 pocket projector](gift:r242) plays HD video on a picture that stretches up to 100 inches on any wall.",
      },
      { kind: "gifts", ids: ["r832", "r1073", "r1053", "r242"] },

      { kind: "h2", text: "Upgrade something he uses every day" },
      {
        kind: "p",
        text: "He probably owns a kitchen knife, a watch, and a kettle already, but they may be the ones he bought in a hurry years ago. Replacing one with a much better version means he notices the gift every time he uses it.",
      },
      {
        kind: "p",
        text: "The [Shun Classic 8-Inch Chef's Knife](gift:r739) is handmade in Japan with a VG-MAX steel core and 68 layers of Damascus cladding, and it handles most of the chopping, slicing, and mincing in a home kitchen. The [Timex Marlin Automatic](gift:r960) reissues a 1960s design with a 21-jewel automatic movement, a green dial, and a black leather strap, and it never needs a battery. For his morning coffee or tea, the [Fellow Stagg EKG Pro](gift:r532) is a gooseneck electric kettle that heats water to the exact degree, which pour-over fans appreciate.",
      },
      { kind: "gifts", ids: ["r739", "r960", "r532"] },

      { kind: "h2", text: "Give him something he'll use up" },
      {
        kind: "p",
        text: "Consumables solve the clutter problem completely. He gets to enjoy them, and when they are gone there is no shelf to clear.",
      },
      {
        kind: "p",
        text: "The [Hot Ones 10 Pack](gift:r468) from Heatonist holds all ten craft hot sauces from a season of the Hot Ones interview show, boxed in order from mild to extreme. A man with a full beard will get real use out of the [Beardbrand Bold Fortune Grooming Set](gift:r924), which pairs beard oil, a matching cologne, and a large comb in a warm, smoky scent of leather, whiskey, saffron, and tobacco. If he runs the grill, Omaha Steaks' [Steak Sampler](gift:r1094) sends eight steaks in four cuts, from T-bones to filet mignon, and the [Spiceology rub collection](gift:r586) gives him twelve mini jars of seasoning blends to try on them, including Smoky Honey Habanero and Korean BBQ.",
      },
      { kind: "gifts", ids: ["r468", "r924", "r1094", "r586"] },

      { kind: "h2", text: "Hand him a new hobby" },
      {
        kind: "p",
        text: "A hobby gives him something new to learn and a reason to set aside an afternoon for it. Look for a kit that includes everything he needs, so he can start on the day he opens the box.",
      },
      {
        kind: "p",
        text: "The [Orvis Clearwater Fly Rod Outfit](gift:r835) is a complete fly fishing setup from the Vermont outfitter founded in 1856: a four-piece rod, a matched reel, and fly line with backing, packed in a rod tube. The [Marcato Atlas 150](gift:r757) is a classic hand-crank pasta machine from a family company in Italy; it rolls dough to 10 thicknesses and cuts fettuccine and tagliolini. On a smaller budget, the [Weller Woodburning Kit](gift:r1056) comes with a 25-watt pen and ten interchangeable tips for burning names and patterns into boards, spoons, and signs.",
      },
      { kind: "gifts", ids: ["r835", "r757", "r1056"] },

      { kind: "h2", text: "Or ask for his stories" },
      {
        kind: "p",
        text: "Sometimes the man who wants nothing would quietly enjoy being asked about his life. [Dad, I Want to Hear Your Story](gift:r993) is a guided journal with more than 300 prompts about his childhood, work, and family, and once it is filled in it becomes a keepsake for his children and grandchildren. [Storyworth](gift:r636) works over a year instead, sending weekly prompts and turning his answers into a hardcover memoir. If he would rather look at photos than write, the [Aura Carver](gift:r93) is a 10-inch digital frame you fill from a phone app, with unlimited free storage for the family pictures he keeps meaning to print.",
      },
      { kind: "gifts", ids: ["r993", "r636", "r93"] },

      { kind: "h2", text: "Narrowing it down" },
      {
        kind: "p",
        text: "If you are torn between these approaches, a little detective work helps. Look at what he uses until it wears out, since that points to an everyday upgrade worth making. Listen for the things he says he would like to try someday, which suggest an experience or a hobby. And ask the people who see him often, because a brother or a close friend may know exactly which team he follows or which hot sauce he keeps reordering.",
      },
      {
        kind: "p",
        text: "Whatever you choose, add a sentence to the card about why you picked it. For someone who insists he needs nothing, knowing the reason is often what makes the gift stick.",
      },
    ],
    cta: "Still stuck? Tell the quiz about his interests and your budget. On the results page, Edit answers lets you set the gift to be for him.",
  },

  {
    slug: "how-much-to-spend-on-a-coworker-gift",
    title: "How much to spend on a coworker gift, with picks at every price",
    description:
      "Spend under $25 on a solo gift, $25 to $60 for a close work friend, and $60 to $150 or more as a group, with gift picks for every tier and occasion.",
    metaTitle: "How much to spend on a coworker gift: $25 to $150+",
    related: ["what-to-send-someone-who-is-sick-or-grieving", "gifts-for-men-who-say-they-dont-need-anything", "how-to-choose-a-gift-by-love-language"],
    published: "2026-08-05",
    updated: "2026-10-19",
    intro: [
      "Most workplace gift questions depend on who the gift is from and how big the moment is. A birthday treat from the person at the next desk calls for something different from a farewell collection taken up by a whole department, and the budget follows from there.",
      "This guide is organized by price. Each tier lists the occasions it usually fits, along with gifts from our catalog that suit a work relationship, meaning friendly and thoughtful without being too personal.",
    ],
    body: [
      { kind: "h2", text: "How much should you spend on a coworker gift?" },
      { kind: "p", text: "There is no fixed rule, but these ranges keep most offices comfortable:" },
      {
        kind: "list",
        items: [
          "From you alone, for a birthday or a thank-you: under $25.",
          "From you alone, for a close work friend or a bigger milestone like a promotion: $25 to $60.",
          "From a small group: $60 to $150, which works out to a modest amount per person.",
          "From the whole team, for a retirement, a long-time colleague's last day, a wedding, or a new baby: $150 and up.",
        ],
      },
      {
        kind: "p",
        text: "When you organize a collection, suggest an amount per person and make it clear that any contribution, including none, is welcome. Most teams include people on very different salaries, and nobody should feel watched. Gifts for a manager are also more comfortable as group gifts, since a solo gift sent upward can look like a bid for favor.",
      },

      { kind: "h2", text: "Under $25: a birthday or a thank-you from you" },
      {
        kind: "p",
        text: "At this price the goal is a small treat that feels chosen, ideally something a little nicer than they would pick up for themselves.",
      },
      {
        kind: "p",
        text: "For the coworker who can't go a day without their latte, a gift card to their favorite coffee shop, or to Starbucks, covers a week of coffee runs. Queen Majesty's [Hot Sauce Trinity](gift:r418) is a gift box of three small-batch New York sauces, from Jalapeño Tequila Lime to Red Habanero Black Coffee. For the office cook, Jacobsen Salt Co.'s [Sea Salt Slide Tin Trio](gift:r424) packs hand-harvested Oregon sea salt into three illustrated pocket tins, including a pinot noir infused salt.",
      },
      { kind: "gifts", ids: ["r418", "r424"] },

      { kind: "h2", text: "$25 to $60: a close colleague or a bigger milestone" },
      {
        kind: "p",
        text: "With a little more room, you can pick something tied to what they enjoy outside of work.",
      },
      {
        kind: "p",
        text: "Chasing Threads' [Stitch Your Own Tea Towel kit](gift:r1027) is a white tea towel printed with nine gold cocktail drawings to fill in with colored embroidery, with thread, a needle, and video lessons for a beginner. A [Candlelight concert gift card](gift:r700) from Fever pays for a string quartet or pianist playing classical pieces and pop tributes in a venue lit by thousands of candles, which makes a generous thank-you after a hard stretch of work. For the tea drinker, Tea Forté's [Frank Lloyd Wright Terra Teapot](gift:r1049) is a 20-ounce stoneware pot etched with an original Wright pattern, with an infuser that brews loose tea for two.",
      },
      { kind: "gifts", ids: ["r1027", "r700", "r1049"] },

      { kind: "h2", text: "$60 to $150: when a few people chip in" },
      {
        kind: "p",
        text: "Pooling a few contributions opens up gifts with real staying power, and this is the range where most team gifts land.",
      },
      {
        kind: "p",
        text: "For a promotion or a new role, a year of [MasterClass](gift:r362) gives someone who loves to learn online classes from experts across every field. Smythson's [Panama weekly journal](gift:r662) is the pocket diary the London stationer introduced in 1908, bound in navy lambskin with week-to-view pages for the year ahead in the new job.",
      },
      { kind: "gifts", ids: ["r362", "r662"] },
      {
        kind: "p",
        text: "For a coworker's wedding, a gift card lets the couple choose what their new home needs, and a Williams Sonoma or Crate & Barrel card goes toward anything from cookware to glassware, including the pieces left over on their registry. If they enjoy a good bottle, treat them to a tasting at a winery near them, where they can try a flight of wines together and bring home a bottle they liked.",
      },
      {
        kind: "p",
        text: "The first months with a new baby leave very little time for cooking. An [Uber and Uber Eats gift card](gift:r135), in whatever amount the group collects, covers takeout on the nights when making dinner is out of the question, and an [Instacart gift card](gift:r768) brings the groceries to their door for the nights they do cook. If the collection grows past about $230, Goldbelly's [restaurant food box subscription](gift:r1091) ships a box of famous dishes from restaurants and bakeries around the country each month, enough to feed four.",
      },
      { kind: "gifts", ids: ["r135", "r768", "r1091"] },
      {
        kind: "p",
        text: "For a farewell, pick something they can use at the send-off or during the break before the new job. The Fujifilm [smartphone photo printer](gift:r274) prints credit-card-size photos from a phone in seconds, which comes in handy at the goodbye party and afterward. A [ResortPass gift card](gift:r1005) books a day at one of more than 2,700 hotel pools and spas, so they can take a real break between jobs.",
      },
      { kind: "gifts", ids: ["r274", "r1005"] },
      {
        kind: "p",
        text: "When a colleague is going through a hard time, send a care package. Spoonful of Comfort's [care package](gift:r600) brings two quarts of soup, six rolls, six cookies, a keepsake ladle, and a card with your message, and the [Serenity Gift Box](gift:r263) from Loved and Found gathers natural spa products for a slow evening at home. For a coworker who has lost someone, [It's OK That You're Not OK](gift:r772) by psychotherapist Megan Devine speaks to grieving people directly, with practical help for the hardest weeks.",
      },
      { kind: "gifts", ids: ["r600", "r263", "r772"] },

      { kind: "h2", text: "$150 and up: a gift from the whole team" },
      {
        kind: "p",
        text: "With the whole team chipping in, you can afford something the person would hesitate to buy for themselves.",
      },
      {
        kind: "p",
        text: "For a new baby, Upon a Box's [Baby Book Library](gift:r39) is a set of classic and bestselling board books for the first years of story time, and Coterie's [diaper and wipes gift subscription](gift:r595) sends monthly deliveries for two to twelve months, with the parents choosing the size when they redeem it.",
      },
      { kind: "gifts", ids: ["r39", "r595"] },
      {
        kind: "p",
        text: "For a wedding or a long-awaited retirement trip, Away's [Carry-On Suitcase](gift:r571) has a hard shell, spinner wheels, and an interior compression system. A gift card toward the stay itself, from Hotels.com or [Airbnb](gift:r309), covers a night or two of the honeymoon or a farewell adventure. For a couple who loves wine, SommSelect's [three-month wine club membership](gift:r1092) sends bottles chosen by a team led by a Master Sommelier, each with tasting notes and food pairings.",
      },
      { kind: "gifts", ids: ["r571", "r309", "r1092"] },
      {
        kind: "p",
        text: "For a milestone birthday or a big promotion, pool the money for a splurge. Sony's [WH-1000XM6 headphones](gift:r596) block out a noisy office with adaptive noise canceling and up to 30 hours of battery. For a plant lover, The Sill's [Best Sellers Duo](gift:r598) sends a monstera and a snake plant already potted in ceramic planters. And for the coworker who spends weekends outdoors, the [GoPro HERO12 Black](gift:r369) is a rugged, waterproof action camera that records stabilized video on hikes and rides.",
      },
      { kind: "gifts", ids: ["r596", "r598", "r369"] },
      {
        kind: "p",
        text: "If the team can't settle on an object, cash in a card signed by everyone is always welcome, especially at a farewell, and an Amazon gift card works almost as well. If they would rather do some good, a [TisBest Charity Gift Card](gift:r769) lets the recipient give the money to any of about 1.8 million US charities.",
      },
      { kind: "gifts", ids: ["r769"] },

      { kind: "h2", text: "Keeping it comfortable" },
      {
        kind: "list",
        items: [
          "Choose something neutral. Clothing, fragrance, and anything that depends on size or personal taste are risky with colleagues you don't know well.",
          "Ask about food before you send it. A quick question to a teammate about dietary restrictions avoids a box of treats nobody can eat.",
          "Check before giving alcohol. Some people don't drink, and some workplaces have rules about it.",
          "Pass a card around. A short note from each person often means as much as the gift, especially at a farewell.",
          "When a colleague is ill or grieving, our guide to [what to send someone who is sick, recovering, or grieving](/blog/what-to-send-someone-who-is-sick-or-grieving) has more ideas.",
        ],
      },
    ],
    cta: "Shopping for one coworker in particular? Tell the quiz the occasion, their interests, and your budget, and it will rank gifts from our catalog.",
  },

  {
    slug: "gifts-for-your-brother-or-sister",
    title: "Gifts for your brother or sister, from game night to their first apartment",
    description:
      "Gift ideas for every kind of sibling, from the game night champion to the one who just moved into their first place, plus a few ideas that cost nothing.",
    metaTitle: "Gifts for your brother or sister · GiftPicker",
    related: ["gifts-for-mom-and-dad-from-morning-to-night", "just-because-gifts-for-your-partner", "gifts-for-men-who-say-they-dont-need-anything"],
    published: "2026-08-19",
    updated: REVISED,
    intro: [
      "Shopping for a sibling is oddly hard. You know their taste better than almost anyone, and you also know they will tell you exactly what they think of whatever you pick.",
      "The ideas below are sorted by the kind of sibling they are. A few are meant to be shared, so you can use them together.",
    ],
    body: [
      { kind: "h2", text: "For the sibling who turns every holiday into game night" },
      {
        kind: "p",
        text: "This is the sibling who pulls out a game the minute dessert is over and still remembers who won last year.",
      },
      {
        kind: "p",
        text: "[Wavelength](gift:r852) is a team party game for 2 to 12 players in which one person gives a clue on a spectrum, like hot to cold, and teammates turn a dial to find the hidden target. Rounds are short, and teams tend to argue over every clue. [Hitster](gift:r877) is a music game for mixed ages: you scan a song card with your phone, hear the track, and place it on your timeline by release year, with more than 300 songs spanning a century. For a head-to-head rivalry, [KLASK](gift:r509) is a Danish wooden tabletop game that plays like a mix of air hockey and foosball, with magnetic strikers and ten-minute matches.",
      },
      { kind: "gifts", ids: ["r852", "r877", "r509"] },

      { kind: "h2", text: "For the one who just got their first place" },
      {
        kind: "p",
        text: "A first apartment comes with plenty of empty shelves and very few nice things, so help them make it feel like home.",
      },
      {
        kind: "p",
        text: "SodaStream's [Art sparkling water maker](gift:r814) has a retro look and a lever for setting the fizz, and its refillable cylinder and reusable bottle replace a fridge full of cans. Our Place's [Titanium Always Pan Pro](gift:r531) is a 10.5-inch frying pan with a coating-free nonstick surface, the kind of pan that makes cooking at home feel less like a chore. If their walls are still bare, Nanoleaf's [Shapes Hexagons](gift:r577) are modular LED light panels they can arrange however they like and control from an app, by voice, or by touch.",
      },
      { kind: "gifts", ids: ["r814", "r531", "r577"] },

      { kind: "h2", text: "For the sibling who's always on the move" },
      {
        kind: "p",
        text: "If they are the one sending photos from a different airport every month, give them something that makes the trip easier.",
      },
      {
        kind: "p",
        text: "Cotopaxi's [Allpa 35L Travel Pack](gift:r569) is a carry-on backpack that opens like a suitcase, with zippered mesh compartments and shoulder straps that tuck away. For long flights and train rides, the [Trtl travel pillow](gift:r970) wraps around the neck like a soft fleece scarf, with an internal support that holds the head upright, and it weighs less than a phone. To keep track of it all, a [scratch-off travel map](gift:r261) lets them reveal each country they have visited on a 23-by-33-inch world map poster.",
      },
      { kind: "gifts", ids: ["r569", "r970", "r261"] },

      { kind: "h2", text: "For the youngest in the family" },
      {
        kind: "p",
        text: "Shopping for a younger sibling is a chance to be the cool one. The [Camp Snap](gift:r454) is a pocket digital camera with no screen and six film-style filters, so every photo stays a surprise until it is uploaded. For a teen who wants a story to tell at school, an [iFLY gift card](gift:r1051) pays for indoor skydiving, where first-time flyers get training from a certified instructor and then fly twice with one-on-one coaching. And the [Nintendo Switch Lite](gift:r205) is a compact handheld console made for playing Switch games anywhere, which makes the next long family drive go a lot faster.",
      },
      { kind: "gifts", ids: ["r454", "r1051", "r205"] },

      { kind: "h2", text: "For the one who remembers everything you did as kids" },
      {
        kind: "p",
        text: "Some siblings can recall every family road trip in detail, including the parts you would rather forget. A gift built from your shared history plays right into that.",
      },
      {
        kind: "p",
        text: "The [RetroViewer with a custom photo reel](gift:r733) pairs a classic stereo viewer with a reel of seven of your own photos, made by a company founded by a former View-Master employee. Shutterfly's [custom photo playing cards](gift:r992) put a family picture on the back of every card, ready for the next card game at the holidays. For the full archive, Artifact Uprising's [hardcover photo book](gift:r637) is fabric-bound and holds up to 200 pictures, enough for every bad haircut and school portrait.",
      },
      { kind: "gifts", ids: ["r733", "r992", "r637"] },
      {
        kind: "p",
        text: "A free idea for this sibling: dig out an old family photo, recreate it together with the same poses and as close to the same outfits as you can manage, and frame the two pictures side by side.",
      },

      { kind: "h2", text: "For the sibling you don't see enough" },
      {
        kind: "p",
        text: "If you live in different cities or keep different schedules, a plan to see each other can be the gift. [Concert tickets](gift:r1072) to see their favorite artist put a date on the calendar, and Bandsintown makes it easy to find a show near them and buy from the official seller. A [Hipcamp gift card](gift:r680) pays for a campsite, cabin, or treehouse on private land near parks, lakes, and beaches, so you can plan a weekend away together. For an afternoon closer to home, a [Topgolf gift card](gift:r994) covers play, food, and drinks at Topgolf venues across the US; check that there is one near them first.",
      },
      { kind: "gifts", ids: ["r1072", "r680", "r994"] },
      {
        kind: "p",
        text: "If the budget is tight, a sibling day costs very little. Pick a morning, plan the whole thing yourself, from breakfast at the diner you went to as kids to a long walk somewhere new, and send them the itinerary as the gift.",
      },
    ],
    cta: "Shopping for a sibling with very specific taste? Tell the quiz what they're into and your budget, and it will rank gifts from our catalog for them.",
  },

  {
    slug: "what-to-send-someone-who-is-sick-or-grieving",
    title: "What to send someone who is sick, recovering, or grieving",
    description:
      "Thoughtful, low-pressure gifts for a friend, relative, or colleague who is ill, recovering, or grieving a person or a pet, plus free ways to help.",
    metaTitle: "What to send someone who is sick or grieving · GiftPicker",
    related: ["how-much-to-spend-on-a-coworker-gift", "gifts-for-mom-and-dad-from-morning-to-night", "how-to-choose-a-gift-by-love-language"],
    published: "2026-07-22",
    updated: REVISED,
    intro: [
      "When someone you care about is ill, recovering from surgery, or grieving, most of us want to do something and also worry about getting it wrong. Look for something they can simply accept. It shouldn't need a thank-you note or any effort from them, and it should fit what they are actually going through.",
      "The ideas below work for a friend, a relative, or a colleague, and they are grouped by situation. Suggestions for the card are at the end.",
    ],
    body: [
      { kind: "h2", text: "Check a few things first" },
      {
        kind: "list",
        items: [
          "Ask someone close to them. A partner, a parent, or a close friend often knows whether they would welcome a delivery, and where they are staying.",
          "Respect their privacy. Share only what they have chosen to share, and keep details about their health out of group chats and card messages.",
          "Ask about food. Treatment and recovery can change what someone is able to eat, and grief can take away an appetite entirely.",
          "Say that no reply is needed. Writing thank-you notes is one more task for someone who is already stretched.",
        ],
      },

      { kind: "h2", text: "Start with the things that cost nothing" },
      {
        kind: "list",
        items: [
          "Reach out. A short text or a quick call that says you are thinking of them, and asks for nothing back, can mean as much as anything in a box.",
          "Offer specific help. “Can I walk the dog on Thursday?” is easier to accept than “Let me know if you need anything.”",
          "Share something to listen to. Send a short list of favorite podcasts or audiobooks for the long hours of rest.",
          "Gather a card. If they are a coworker or part of a club or team, pass a card around so they can see how many people are rooting for them.",
        ],
      },

      { kind: "h2", text: "If they're recovering at home: meals and treats" },
      {
        kind: "p",
        text: "Someone resting at home after surgery or an illness usually needs food they don't have to cook and comfortable ways to pass the time, so start with meals.",
      },
      {
        kind: "p",
        text: "An [Instacart gift card](gift:r768) covers groceries, delivery fees, and tips, and it never expires, so they can use it whenever they need a restock. An [Uber and Uber Eats gift card](gift:r135) handles takeout on the nights when nobody feels like cooking, and a HelloFresh gift card brings meal kits with pre-measured ingredients for the days they feel up to cooking. For anything else they need, an Amazon gift card arrives by email the same day.",
      },
      { kind: "gifts", ids: ["r768", "r135"] },
      {
        kind: "p",
        text: "For treats and easy pantry meals, Stonewall Kitchen's [Best of the Best Gift Basket](gift:r1093) packs twenty of its favorites, from Wild Maine Blueberry Jam to pancake mix and pasta sauce, into a reusable wicker basket, enough for easy breakfasts and dinners while they recover. For someone who eats keto or gluten-free, Wonder Monday's [keto cheesecakes](gift:r158) come in four flavors with zero grains or gluten. Sugarfina's [Champagne Bears](gift:r650) are gummies made with Dom Pérignon champagne that contain no alcohol, and Teaspressa's [Champagne Bellini Mixer Kit](gift:r1095) holds 18 handmade fruit cubes to drop into prosecco, or into sparkling water for a mocktail, on the day they feel like celebrating.",
      },
      { kind: "gifts", ids: ["r1093", "r158", "r650", "r1095"] },

      { kind: "h2", text: "For the long days on the couch" },
      {
        kind: "p",
        text: "Recovery involves a lot of waiting, so look for gifts that make the waiting a little more comfortable.",
      },
      {
        kind: "p",
        text: "Thistle Farms' [essential oil roll-on set](gift:r801) has Calm, Balance, and Focus blends handcrafted by women survivors at the Nashville nonprofit, and the pocket-size rollers need no diffuser. The Qi's [Daily Ritual Flower Tea Set](gift:r612) comes with nine whole blooms and a glass cup for brewing caffeine-free tea. The [Bearaby Snuggler](gift:r771) is a weighted, bottle-shaped pillow with a clay-based fill that warms in the microwave in about a minute and holds heat for up to an hour, so it can rest on the stomach, back, or lap.",
      },
      { kind: "gifts", ids: ["r801", "r612", "r771"] },
      {
        kind: "p",
        text: "An [Audible gift membership](gift:r874) gives them one audiobook credit a month, and it doesn't auto-renew. [The Little Book of Hygge](gift:r896) by Meik Wiking is a cozy, illustrated read about candlelight, warm drinks, and unhurried time, which suits a slow week at home. And for when they are back on their feet, a [Heyday facial gift card](gift:r1003) pays for a 50-minute facial built around a skin analysis; check that there is a studio near them first.",
      },
      { kind: "gifts", ids: ["r874", "r896", "r1003"] },

      { kind: "h2", text: "If it's a longer stretch of treatment" },
      {
        kind: "p",
        text: "A long illness changes the kind of help that is useful. Look for gifts that keep working over weeks, or that brighten the room where someone spends most of their time.",
      },
      {
        kind: "p",
        text: "Living plants bring some green to a room that hasn't seen much fresh air lately. The Sill's [Houseplant of the Month Club](gift:r1075) delivers a new plant in a ceramic planter every month, and its [Best Sellers Duo](gift:r598) sends a monstera and a snake plant at once. For someone who likes to grow their own, the self-watering [Click & Grow Smart Garden 3](gift:r613) grows herbs and greens on the counter under its own lights, and Truelove Seeds' [African Diaspora Collection](gift:r1097) pairs four heritage seed packets, including the Paul Robeson tomato, with illustrated postcards that tell each seed's story, which gives them something to plant next spring.",
      },
      { kind: "gifts", ids: ["r1075", "r598", "r613", "r1097"] },
      {
        kind: "p",
        text: "Framebridge's [custom framed photo](gift:r766) prints a favorite picture of yours, frames it behind a white mat, and ships it in a gift box with a personal note.",
      },
      { kind: "gifts", ids: ["r766"] },

      { kind: "h2", text: "If they've lost someone" },
      {
        kind: "p",
        text: "When someone is grieving, the main thing is to let them know you are thinking of them. Keep the gift modest, and lean toward food for the household or something that honors the person who died.",
      },
      {
        kind: "p",
        text: "Harry & David's [Sympathy Gift Box](gift:r767) holds pears, apples, cheddar, summer sausage, crackers, and baked goods, packed in a box that can be set out when visitors come by. [Healing After Loss](gift:r774) by Martha Whitmore Hickman offers a short reading for every day of the year, which suits the days when a whole book feels impossible. A [TisBest Charity Gift Card](gift:r769) lets the family give to a charity the person they lost cared about. And The Little Market's candles, now made by Prosperity Candle, include an [In Loving Memory personalized candle](gift:r1096) with the name and date you choose, hand-poured by a woman artisan who came to the US as a refugee.",
      },
      { kind: "gifts", ids: ["r767", "r774", "r769", "r1096"] },

      { kind: "h2", text: "If they've lost a pet" },
      {
        kind: "p",
        text: "Friends, family, and coworkers often heard about that dog or cat every week, so a small acknowledgment shows you understand how much the loss hurts.",
      },
      {
        kind: "p",
        text: "The [Savor Pet Story Box](gift:r776) has a 5 by 7 photo frame on the front and three lidded compartments inside for a collar, tags, and other keepsakes. [Goodbye, Friend](gift:r775) by Gary Kowalski offers stories and advice for anyone grieving an animal, including how to talk with children about the loss. You can also make a [memorial donation to the ASPCA](gift:r778), which sends the family a card by email right away or by mail within 3 to 10 business days.",
      },
      { kind: "gifts", ids: ["r776", "r775", "r778"] },

      { kind: "h2", text: "What to write in the card" },
      {
        kind: "p",
        text: "Keep it short and sincere. Acknowledge what happened, offer support without asking them to do anything, and leave out advice or comparisons with your own experience. A few starting points:",
      },
      {
        kind: "list",
        items: [
          "For an illness or recovery: “Thinking of you and hoping each day gets a little easier. I'll check in next week, and there's no need to reply.”",
          "For a loss: “I'm so sorry for your loss. I'm thinking of you and your family.”",
          "For a pet: “I'm so sorry about Biscuit. I know how much he meant to you.”",
        ],
      },
      {
        kind: "p",
        text: "If the card is from a group, such as your team at work, a short line from each person adds up to something that feels supportive without being overwhelming.",
      },
    ],
    cta: "Looking for a sympathy gift? Choose who it's for and Sympathy in the quiz to see only the gifts we've hand-picked for someone who is grieving.",
  },

  {
    slug: "gifts-for-mom-and-dad-from-morning-to-night",
    title: "Gifts for Mom and Dad, from morning coffee to weekend getaways",
    description:
      "A short list of gifts for Mom and Dad: a better morning coffee, dinners with a night off, weekend outings, and a video montage from the whole family.",
    metaTitle: "Thoughtful gifts for Mom and Dad · GiftPicker",
    related: ["gifts-for-men-who-say-they-dont-need-anything", "gifts-for-your-brother-or-sister", "gifts-for-grandparents"],
    published: "2026-09-09",
    updated: REVISED,
    intro: [
      "Parents spend years looking after everyone else, then insist they don't need a thing when their own birthday comes around. Finding a gift that feels worthy of all that can be a lot of pressure.",
      "Picture a regular week in their house. Where do they start the morning, what is for dinner, and what do they do on a free Saturday? The gifts below follow that week from the first cup of coffee to a weekend away. There are only a handful, and most are the kind of thing the whole family can chip in on.",
    ],
    body: [
      { kind: "h2", text: "For their morning coffee" },
      {
        kind: "p",
        text: "In plenty of houses the day starts with coffee, so begin there. The [Ember Mug 3](gift:r293) holds coffee or tea at the exact temperature they choose, adjustable on the mug or in the app, so the first cup doesn't go cold while they read the news. For parents who love a café drink, Nespresso's [Vertuo Next with the Aeroccino3 milk frother](gift:r606) makes espresso, coffee, cappuccinos, and lattes at home, with the frother turning milk into foam at the press of a button.",
      },
      { kind: "gifts", ids: ["r293", "r606"] },

      { kind: "h2", text: "For dinner at home" },
      {
        kind: "p",
        text: "If they have cooked for the family for decades, give them a few nights off. Goldbelly's [monthly restaurant food box subscription](gift:r1091) sends famous dishes from restaurants and bakeries around the country, like pizza, barbecue, cakes, and pies, and each box serves at least four. For the nights they do cook, Le Creuset's [cast iron round oven](gift:r62) is an enameled Dutch oven for a Sunday roast or a big pot of soup, and the [AeroGarden Harvest](gift:r368) grows fresh herbs and greens on the counter all year with no soil, so the basil is always a snip away.",
      },
      { kind: "gifts", ids: ["r1091", "r62", "r368"] },

      { kind: "h2", text: "For the weekends" },
      {
        kind: "p",
        text: "For parents who like to get out on weekends, the [National Parks Annual Pass](gift:r201) covers entry to federal recreation lands for a full year and admits everyone in the car, so it works for a road trip with the grandkids too. Pair it with the official [Passport To Your National Parks](gift:r887), a spiral-bound book for collecting free cancellation stamps at more than 400 park sites, so every visit becomes a dated keepsake. For a quieter weekend closer to home, a [ResortPass gift card](gift:r1005) books a day at a hotel pool or spa near them, with a cabana or a treatment if they like.",
      },
      { kind: "gifts", ids: ["r201", "r887", "r1005"] },

      { kind: "h2", text: "A video montage from the whole family" },
      {
        kind: "p",
        text: "One of the gifts parents love most costs nothing but a little organizing: a short video of the people they love, each sharing a memory or a wish. It works for a milestone birthday, an anniversary, or a retirement.",
      },
      {
        kind: "list",
        items: [
          "Pick a deadline two or three weeks before the day, and ask family and friends to record a clip of 30 seconds or less on their phones, held sideways, somewhere quiet and well lit.",
          "Give everyone the same simple prompt, such as a favorite memory with them or something they taught you, so the clips fit together.",
          "Collect everything in one shared folder or album, for example a shared Google Drive folder, and add a few old photos and home videos while you are at it.",
          "Put it together in a free editor such as iMovie, keep the finished video under about five minutes, and end with the whole family saying happy birthday or congratulations together.",
          "Play it at the celebration with everyone in the room, then send them the file so they can watch it whenever they like.",
        ],
      },

      { kind: "h2", text: "Making it a family gift" },
      {
        kind: "p",
        text: "Several of these, like the Nespresso machine, the Le Creuset, or the Goldbelly subscription, are easy to split among siblings. Agree on one gift early, let one person handle the ordering, and ask everyone to add a line to the card, so your parents get to open one thoughtful present from all of you together.",
      },
      {
        kind: "p",
        text: "If you live nearby, add something free: show up one evening to cook dinner with them, and stay for dessert.",
      },
    ],
    cta: "Shopping for just one of them? Tell the quiz about Mom or Dad, their interests, and your budget, and it will rank gifts from our catalog.",
  },

  {
    slug: "just-because-gifts-for-your-partner",
    title: "Just-because gifts for your partner",
    description:
      "Surprise gifts for your partner for no reason at all: ideas for a night in, a night out, a big gesture, a little pampering, keepsakes, and small treats.",
    related: ["how-to-choose-a-gift-by-love-language", "gifts-for-your-brother-or-sister", "gifts-for-mom-and-dad-from-morning-to-night"],
    published: "2026-09-24",
    updated: REVISED,
    intro: [
      "Birthdays and anniversaries come with a deadline, so those gifts tend to get planned. A just-because gift can turn up on any weeknight, for no reason except that you were thinking of them, and that is often the one your partner remembers.",
      "Here are just-because gifts sorted by the kind of evening or mood they suit, plus a few ideas that cost nothing at all.",
    ],
    body: [
      { kind: "h2", text: "For a night in" },
      {
        kind: "p",
        text: "[We're Not Really Strangers: Couples Edition](gift:r406) is a card game for two with 150 questions across three levels, written to help couples learn something new about each other. [The Fox in the Forest Duet](gift:r404) is a cooperative card game for exactly two players, in which you move through a storybook forest as a team without talking strategy.",
      },
      {
        kind: "p",
        text: "For a date night that comes to you, Priority Wine Pass's [virtual wine tasting package](gift:r313) ships wines from a small winery along with a live tasting session, and Dandelion Chocolate's [virtual chocolate tasting class](gift:r1015) sends five single-origin bars and a code for a live hour-long class on how to taste them. If you would rather cook, Williams Sonoma's [DIY Sushi Kit](gift:r96) has the ingredients for seasoned sushi rice and a rolling mat, so dinner becomes something you make together.",
      },
      { kind: "gifts", ids: ["r406", "r404", "r313", "r1015", "r96"] },

      { kind: "h2", text: "For a night out" },
      {
        kind: "p",
        text: "Book the whole evening yourself and tell them only what time to be ready. A [Board & Brush gift card](gift:r1013) covers a workshop where an instructor guides you through staining and stenciling a wood sign or tray, and the studios are BYOB. A [Melting Pot gift card](gift:r1012) turns a weeknight into a long dinner of cheese fondue, a main course cooked at the table, and chocolate to finish. Or book a [Sur La Table cooking class](gift:r363), where a chef walks the two of you through a new menu in a real kitchen. All three have locations around the country, so check for one near you first.",
      },
      { kind: "gifts", ids: ["r1013", "r1012", "r363"] },

      { kind: "h2", text: "For a big gesture or a weekend away" },
      {
        kind: "p",
        text: "A [sunrise hot air balloon ride](gift:r365) ends with a champagne toast. If a trip is already on the calendar, a [Flytographer session](gift:r123) books a local photographer for a private shoot wherever you are traveling, so you finally come home with photos of the two of you together. And for a weekend you decide on at the last minute, a [CityPASS](gift:r1052) bundles tickets to three to five top museums, aquariums, and landmarks in one of more than a dozen US cities. Balloon flights and CityPASS both depend on location, so look up the launch sites and the city list before you book.",
      },
      { kind: "gifts", ids: ["r365", "r123", "r1052"] },

      { kind: "h2", text: "For a little pampering" },
      {
        kind: "p",
        text: "Treat the partner who never makes time for themselves. Olfactory NYC's [at-home custom scent experience](gift:r919) lets them sample scents at home, order blends of their favorites, and finish with a 50 ml bottle of their own fragrance with their name on the label. Mount Lai's [jade facial spa set](gift:r920) pairs a gua sha and a roller for a few calm minutes of facial massage, and the gua sha won a 2022 Allure Best of Beauty award. For a bath night, add Herbivore's [Coco Milk bath soak](gift:r894) to the water; the powdered coconut milk and vanilla leave skin soft. And after a long day at a screen, Hukka's [Orbits Eye Stones](gift:r893) are two rings of Finnish soapstone that hold the cold from the fridge and rest on tired eyes.",
      },
      { kind: "gifts", ids: ["r919", "r920", "r894", "r893"] },

      { kind: "h2", text: "For the sentimental one" },
      {
        kind: "p",
        text: "Each of these is made from your own names, photos, or old T-shirts. Patricia Carlin's [Intersection of Love print](gift:r731) is a black-and-white photo of two crossing street signs printed with your names and the years that matter to you. Liberty Puzzles turns a favorite photo of the two of you into a [custom wooden jigsaw](gift:r943) with whimsy pieces shaped like animals and objects, which doubles as a night-in project. And if they keep a drawer of old concert and team T-shirts they can't part with, a [Project Repat T-shirt quilt gift card](gift:r764) turns them into a fleece-backed quilt sewn in North Carolina.",
      },
      { kind: "gifts", ids: ["r731", "r943", "r764"] },

      { kind: "h2", text: "Small surprises for an ordinary day" },
      {
        kind: "p",
        text: "If you share the couch with a dog or cat, try Companion Candles' [Cuddle Me Cozy Candle](gift:r331), which is made to be pet-friendly and smells of fresh linen, clean cotton, and warm musk. Runamok's [Sugarmaker's Cut maple syrup](gift:r421) is organic Vermont syrup from the season's best runs, in a heavy glass bottle that makes Saturday pancakes feel like an occasion. For the tea drinker, Tea Forté's [KATI steeping cup](gift:r651) is a double-walled ceramic tumbler with an infuser, so a good cup of loose tea is only a few minutes away.",
      },
      { kind: "gifts", ids: ["r331", "r421", "r651"] },

      { kind: "h2", text: "And a few that cost nothing" },
      {
        kind: "list",
        items: [
          "Leave a note where they will find it: in a coat pocket, a lunch bag, or on the bathroom mirror. Two lines about something you noticed this week are plenty.",
          "Plan the whole date yourself, down to the reservation and the babysitter, so all they have to do is show up.",
          "Take over the chore they like least for a week, without being asked and without mentioning it.",
        ],
      },
      {
        kind: "p",
        text: "When you give it, skip the big buildup. Leave it on the kitchen table or hand it over at the end of a regular day, with a line about why it made you think of them.",
      },
    ],
    cta: "Want ideas matched to your partner's interests? Tell the quiz a little about them and your budget, and it will rank gifts from our catalog.",
  },
];

/** Newest first. */
export const POSTS: Post[] = [...ALL_POSTS].sort((a, b) => b.published.localeCompare(a.published));
