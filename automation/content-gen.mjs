#!/usr/bin/env node
// Marketing content generator: short-video scripts, Pinterest pins, captions and a 30-day calendar, built from catalogue facts.
// Everything it writes is a DRAFT for the owner to approve. It publishes nothing and creates no accounts.
//   node automation/content-gen.mjs [--start 2027-01-11] [--focus slug,slug]
import { writeFileSync, mkdirSync } from 'node:fs';
import { root, config, peaks, loadDb, arg, today } from './lib.mjs';

const cfg = config(), all = peaks(), site = cfg.brand.domain, price = p => '£' + p / 100;
const from = cfg.formats.reduce((a, f) => Math.min(a, f.price), 1e9), a3 = cfg.formats.find(f => f.id === 'a3');
const link = (slug, source, campaign) => `${site}/prints/${slug}/?utm_source=${source}&utm_medium=social&utm_campaign=${campaign}`;
const tagsFor = p => { const t = ['hillwalking', 'ukhiking', p.country === 'Scotland' ? 'scottishhighlands' : p.country === 'Wales' ? 'eryri' : p.region === 'Lake District' ? 'lakedistrict' : 'ukmountains', p.slug.replace(/-/g, ''), 'mapart', 'dataart']; if (p.classes.includes('Munro')) t.push('munrobagging'); if (p.classes.includes('Wainwright')) t.push('wainwrights'); if (p.classes.includes('Yorkshire Three Peaks')) t.push('yorkshirethreepeaks'); return [...new Set(t)].slice(0, 7).map(x => '#' + x).join(' '); };
const first = s => s.split(/(?<=\.)\s/)[0];

// Five repeatable video formats. Each lists what must be filmed for real: nothing here asks for staged reviews or fake unboxings.
const FORMATS = [
  { id: 'watch-it-draw', name: 'Watch it draw', asset: 'marketing/video/<slug>-draw.mp4 (generate with: node automation/make-assets.mjs --video <slug>)', build: p => ({
    hook: `Every line here is a slice through ${p.name}.`,
    beats: [`0–2s  Blank sheet. Text: "${p.name}, ${p.heightM.toLocaleString('en-GB')} m"`, '2–6s  Ridgelines draw back to front (generated animation)', '6–8s  Summit triangle lands; title and grid reference appear', `8–10s Summit line types itself: "Summited 14 June 2026"`, '10–12s End card: "Drawn from elevation data. Add your own date."'],
    voice: `This is ${p.name}, drawn from elevation data. Sixty-odd slices, west to east, stacked from the far side to the near side. The little triangle is the summit. And that last line is yours.`,
    caption: `${p.name} in sixty-six lines. ${first(p.blurb)} Plotted from open elevation data, with space underneath for the day you got up it.`, }) },
  { id: 'guess-the-hill', name: 'Guess the hill', asset: 'generated animation with the title hidden', build: p => ({
    hook: 'Can you name this hill from its outline?',
    beats: ['0–2s  Text: "Name the hill. Clue: ' + p.region + '"', '2–7s  Ridgelines draw with no title', '7–9s  Pause on finished drawing. Text: "Answer in 3…"', `9–11s Title appears: ${p.name}`, '11–13s Text: "Which one should we draw next?"'],
    voice: `Name the hill. Your clue: ${p.region}, ${p.heightM} metres. … It's ${p.name}. Tell us which one we should draw next.`,
    caption: `Did you get it? ${p.name}, ${p.region}. Tell us the hill you'd want on your wall and we'll see if the data does it justice.`, }) },
  { id: 'two-views', name: 'Ridgeline vs contour', asset: 'screen recording of the product page toggling views and colourways', build: p => ({
    hook: `Same hill, two ways of seeing it.`,
    beats: [`0–2s  ${p.name} ridgeline, Ink on Paper`, '2–5s  Tap "Contour": plan view appears', '5–9s  Tap through the five colourways', '9–11s Type a summit line', '11–13s Text: "Which would you hang?"'],
    voice: `Ridgeline is the hill as you'd see it looking north. Contour is the hill as a map reader sees it. Same data, same summit. Which would you hang?`,
    caption: `${p.name}: profile or plan? Both are drawn from the same elevation data. Heights are stretched on the ridgeline so the shape reads on a wall; the contour is true to plan.`, }) },
  { id: 'the-line', name: 'The line under the print', asset: 'FILM: hand writing a date in a notebook, or the summit photo the line refers to (owner footage)', build: p => ({
    hook: 'What would you write under yours?',
    beats: ['0–3s  Real summit photo or notebook (owner footage)', `3–7s  ${p.name} print with the line being typed: "Our first ${p.classes.includes('Munro') ? 'Munro' : p.classes.includes('Wainwright') ? 'Wainwright' : 'summit'} · 3 May 2026"`, '7–10s Three more example lines cycle: "No view whatsoever" / "Dad\'s 60th" / "She said yes at the trig point"', '10–12s Text: "Up to 60 characters. Free."'],
    voice: `Under every print there's room for one line. A date. A first. The thing you still say about that day. Up to sixty characters, and it doesn't cost extra.`,
    caption: `The line under the print is the bit people keep. What would yours say? (${p.name} shown.)`, }) },
  { id: 'how-its-made', name: 'From numbers to print', asset: 'screen recording: elevation grid → drawing (generated) + FILM a real print once a sample exists', build: p => ({
    hook: 'This print started as 35,000 numbers.',
    beats: ['0–3s  Grid of height values scrolling', '3–6s  Text: "Height of the ground, every few tens of metres"', `6–10s The grid becomes the ${p.name} ridgeline`, '10–13s Summit height, coordinates, grid reference appear', '13–15s Real print on a wall (only once a sample has been photographed)'],
    voice: `We don't sketch these. Each print starts as a grid of heights from open elevation data. Slice it, stack it, and you get ${p.name}.`,
    caption: `How a hill becomes a drawing: open elevation data, about 35,000 height samples, and a lot of thin lines. ${p.name}, ${p.heightM.toLocaleString('en-GB')} m.`, }) },
];
export const pinFor = (p, variant) => ({
  title: variant === 'personal' ? `${p.name} print with your summit date | personalised hill walking gift` : `${p.name} ridgeline print | ${p.region} wall art drawn from elevation data`,
  description: `${first(p.blurb)} A ${variant === 'personal' ? 'personalised ' : ''}print of ${p.name} (${p.heightM.toLocaleString('en-GB')} m) plotted line by line from open elevation data, in ridgeline or contour view and five colourways. Add the date you reached the top. Digital download from ${price(from)}, A3 print ${price(a3.price)}. Made to order.`.slice(0, 500),
  board: p.country === 'Scotland' ? 'Scottish mountain prints' : p.country === 'Wales' ? 'Welsh mountain prints' : p.region === 'Lake District' ? 'Lake District prints' : 'British hill prints',
  alt: `Line-drawn ${variant === 'personal' ? 'personalised ' : ''}poster of ${p.name} (${p.region}) showing the mountain as stacked ridgelines with its height and grid reference.`,
  image: `marketing/pins/${p.slug}-${variant}.jpg`, link: link(p.slug, 'pinterest', `pin-${variant}`),
  keywords: [`${p.name} print`, `${p.region} wall art`, 'hill walking gift', 'mountain print', 'personalised hiking gift', ...p.classes.map(c => `${c} gift`)].join(', '),
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const trends = loadDb('trends', null);
  const order = ['ben-nevis', 'helvellyn', 'yr-wyddfa', 'scafell-pike', 'suilven', 'tryfan', 'buachaille-etive-mor', 'pen-y-fan', 'catbells', 'an-teallach', 'ingleborough', 'blencathra', 'schiehallion', 'cadair-idris', 'ben-lomond', 'kinder-scout', 'slieve-donard', 'the-storr'];
  const focus = (arg('focus') || '').split(',').filter(Boolean);
  const queue = [...new Set([...focus, ...order, ...all.map(p => p.slug)])].map(s => all.find(p => p.slug === s)).filter(Boolean);
  const start = new Date(arg('start') || Date.now() + 14 * 864e5); // default: two weeks out, leaving time for approval
  mkdirSync(root + 'marketing/scripts', { recursive: true });
  const header = `> **DRAFT for owner approval — nothing here has been published.** Generated ${today()} by automation/content-gen.mjs from catalogue facts.\n> Rules followed: no invented reviews or customer stories, no claims about delivery speed or print quality until a sample and supplier are confirmed, no footage presented as real unless it is.\n\n`;

  // --- scripts: 20 videos (4 per week for 5 weeks), rotating formats and hills
  const videos = [];
  for (let i = 0; i < 20; i++) { const p = queue[i % queue.length], f = FORMATS[i % FORMATS.length], s = f.build(p); videos.push({ n: i + 1, p, f, s }); }
  writeFileSync(root + 'marketing/scripts/short-video-scripts.md', `# Short-video scripts (TikTok · Instagram Reels · YouTube Shorts)\n\n${header}Each script is one vertical video, 10–15 seconds, posted to all three platforms. "Generated" assets are made by \`node automation/make-assets.mjs\`; anything marked FILM needs real footage from the owner.\n\n` + videos.map(({ n, p, f, s }) => `## ${String(n).padStart(2, '0')} · ${f.name} · ${p.name}\n\n- **Hook (first line on screen):** ${s.hook}\n- **Asset:** ${f.asset.replace('<slug>', p.slug)}\n- **Shots:**\n${s.beats.map(b => `  - ${b}`).join('\n')}\n- **Voice-over (optional):** ${s.voice}\n- **Caption:** ${s.caption}\n- **Hashtags:** ${tagsFor(p)}\n- **Link in bio / pinned comment:** ${link(p.slug, 'tiktok', f.id)} (swap \`utm_source\` for instagram or youtube)\n`).join('\n'));

  // --- pins: one per day, two variants per hill
  const pins = [];
  for (let i = 0; i < 30; i++) { const p = queue[Math.floor(i / 2) % queue.length], v = i % 2 ? 'personal' : 'plain'; pins.push({ day: i + 1, slug: p.slug, variant: v, ...pinFor(p, v) }); }
  const csv = v => `"${String(v).replace(/"/g, '""')}"`;
  mkdirSync(root + 'marketing/pins', { recursive: true });
  writeFileSync(root + 'marketing/pins/pins.csv', ['Title,Media file,Pinterest board,Description,Link,Publish date,Keywords,Alt text', ...pins.map(x => [x.title, x.image, x.board, x.description, x.link, new Date(+start + (x.day - 1) * 864e5).toISOString().slice(0, 10), x.keywords, x.alt].map(csv).join(','))].join('\n') + '\n');

  // --- community and search plan
  writeFileSync(root + 'marketing/community-and-seo.md', `# Communities and search\n\n${header}## Communities: where, and on what terms\n\nSelf-promotion rules differ everywhere and are enforced. Read each community's rules on the day; if in doubt, ask the moderators first. Never post from more than one account, never pretend to be a customer, and never drop a bare link.\n\n| Where | What to post | What not to do |\n|---|---|---|\n| Hill-walking and Munro-bagging groups (Facebook, forums) | Only where the rules allow makers to post, or in designated "show your work" threads. Lead with the drawing of a hill the group cares about and how it was made. | No link in the post unless the rules allow it. No repeat posts. |\n| Reddit: data-visualisation and map communities | A genuine "how I drew British hills from open elevation data" write-up with the method and source data. These communities value original work and usually require the author to say it is theirs. | Do not post in hiking subreddits that ban self-promotion. Disclose that you sell the prints. |\n| Reddit: UK hiking communities | Take part as a walker. Answer questions. Mention the shop only if someone asks about prints or gifts, and say it is yours. | No drive-by promotion. |\n| Instagram / TikTok hill-walking creators | Comment as the brand on posts about hills in the range. Later: offer a free digital file of a creator's own summit in exchange for honest feedback, clearly disclosed as gifted. | No paid placements (budget is £0). No scripted "reviews". |\n| Local: walking clubs, mountain-rescue fundraisers | Offer a print as a raffle prize once physical fulfilment works. | Costs a print, so it needs owner sign-off. |\n\n### Draft post: "I drew ${queue[0].name} from elevation data" (for a data-visualisation community)\n\n> I've been turning open elevation data into line drawings of British hills. This is ${queue[0].name}: about sixty west-to-east slices through a ${queue[0].spanKm} km square, stacked north to south so nearer ground hides what's behind it. Height is exaggerated so the shape reads.\n>\n> Data: Terrain Tiles on the AWS open data registry (SRTM / EU-DEM for Britain). Tooling: a few hundred lines of JavaScript, no libraries: decode the PNG tiles, bilinear-sample a grid, smooth, draw SVG paths.\n>\n> Things I learned: knife-edge ridges come out blunt at 30 m resolution; small hills need a tighter frame or they vanish; contour plots of the same grid look completely different in character.\n>\n> Full disclosure: I sell these as prints. Happy to share the method in the comments.\n\n## Search content plan\n\nSearch volumes below are **not verified**: the keyword tools were not reachable from the build environment. Confirm in Google Search Console once the site is indexed, and let real impressions decide what to write next.\n\n| Page | Target query (unverified) | Status |\n|---|---|---|\n| /prints/&lt;hill&gt;/ × ${all.length} | "&lt;hill&gt; print", "&lt;hill&gt; poster", "&lt;hill&gt; wall art" | Built |\n| /guides/hill-lists-explained/ | "munros corbetts wainwrights difference" | Built |\n| /guides/what-to-write-on-a-summit-print/ | "what to write on a personalised print" | Built |\n| /guides/how-the-prints-are-drawn/ | "ridgeline map", "joy plot mountain" | Built |\n| /guides/gifts-for-munro-baggers/ | "munro bagger gift" | Built |\n| /guides/three-peaks-challenge-gifts/ | "three peaks challenge gift" | Built |\n| /guides/wainwright-completion-gifts/ | "wainwrights completion gift" | Built |\n| /areas/&lt;area&gt;/ × 4 (Lake District, Eryri, Scotland, Dales & Peak) | "lake district prints", "snowdonia prints" | Built |\n\n${trends?.candidates?.length ? `### Hills people are looking for (from the trend scan, ${trends.generated})\n\n${trends.candidates.slice(0, 8).map(c => `- ${c.name}: ${c.signals.join('; ')}`).join('\n')}\n` : ''}`);

  // --- 30-day calendar
  const dayName = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const videoDays = [1, 3, 5, 6]; // Tue, Thu, Sat, Sun when day 0 is Monday
  let v = 0; const rows = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(+start + i * 864e5), dow = (d.getDay() + 6) % 7, pin = pins[i], cells = [];
    if (videoDays.includes(dow) && v < videos.length) { const x = videos[v++]; cells.push(`Video ${String(x.n).padStart(2, '0')}: ${x.f.name}, ${x.p.name}`); }
    cells.push(`Pin: ${all.find(p => p.slug === pin.slug).name} (${pin.variant})`);
    if (dow === 2 && i < 28) cells.push(['Publish guide: gifts for Munro baggers', 'Publish guide: Three Peaks gifts', 'Publish guide: Wainwright completion gifts', 'Community post (data-visualisation write-up), if rules allow'][Math.floor(i / 7) % 4]);
    if (dow === 0) cells.push('Review last week\'s numbers (npm run weekly)');
    rows.push(`| ${i + 1} | ${dayName(d)} | ${cells.join('<br>')} |`);
  }
  writeFileSync(root + 'marketing/calendar.md', `# 30-day content calendar\n\n${header}Starts ${dayName(start)} (change with \`--start YYYY-MM-DD\`). Rhythm: four short videos a week cross-posted to TikTok, Reels and Shorts; one fresh pin a day; one search guide or community post a week; a weekly numbers review.\n\nThis is about 5–6 hours of the owner's time a week, mostly filming and posting. Posting and account creation are not automated and need approval.\n\n| Day | Date | Planned |\n|---|---|---|\n${rows.join('\n')}\n\n## Dates worth planning around (2027)\n\n- **14 February, Valentine's Day:** "where we got engaged / first walked together" prints. Last order date depends on the supplier's lead time, which is not confirmed.\n- **7 March, Mothering Sunday (UK)** and **20 June, Father's Day (UK):** the strongest gifting moments for this product. Confirm both dates before scheduling.\n- **Spring bank holidays and the summer Munro season:** "first summit of the year" content.\n- **October–December:** Christmas gifting. Publish last-order dates only once real delivery times are known.\n`);
  console.log(`content-gen: ${videos.length} video scripts, ${pins.length} pins, 30-day calendar and community/search plan written to marketing/ (drafts, unpublished)`);
}
