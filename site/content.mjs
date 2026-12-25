// Long-form copy: guides (search content) and policy pages. Kept factual; nothing here promises what the business cannot yet do.
export const guides = cfg => [
 { slug: 'how-the-prints-are-drawn', label: 'Guide · Method', title: 'How the prints are drawn', desc: 'From elevation data to a ridgeline or contour print: the method behind every Trig & Tarn drawing, and what it does and does not show.', html: `
<p class="lede">No one sketches these by hand, and no one traces a photograph. Each print starts as a grid of numbers: the height of the ground, sampled every few tens of metres.</p>
<h2>1. A grid of heights</h2>
<p>We take open elevation data for a rectangle of ground centred on the summit, usually between six and thirteen kilometres across, and sample it into a grid of about 35,000 points. A light smoothing pass removes speckle without flattening real features.</p>
<h2>2. Two ways of looking</h2>
<p><b>Ridgeline</b> prints slice the ground west to east, sixty-odd times, and stack the slices from the far north to the near south. Each slice hides whatever lies behind it, so the hill builds up the way it would if you stood to the south and looked north. Height is exaggerated, and by a different amount on each print, because a true-scale Kinder Scout would be a nearly flat line.</p>
<p><b>Contour</b> prints are plan views with north at the top. Lines join points of equal height, with every fifth line drawn heavier, exactly as on a walking map. The interval is printed on the sheet.</p>
<h2>3. The details underneath</h2>
<p>The summit is marked with a small triangle. Below the drawing sit the height in metres and feet, the latitude and longitude, and for hills in Great Britain the Ordnance Survey grid reference, calculated from the coordinates. Your own line goes beneath that.</p>
<h2>What the drawings are not</h2>
<p>They are not maps to walk by. The data resolves the ground at roughly 30 metres, so a knife-edge such as the Cuillin ridge is drawn a little blunter and lower than it is. We check every hill against its published height and position before it goes on sale, and the published height is the one printed.</p>
<p><a class="btn" href="/prints/">Browse the prints</a></p>` },
 { slug: 'hill-lists-explained', label: 'Guide · Hill lists', title: 'Munros, Corbetts, Wainwrights: the hill lists explained', desc: 'What makes a Munro a Munro, how Corbetts and Wainwrights differ, and which lists the well-known British hills belong to.', html: `
<p class="lede">British hill walkers like a list. Here are the ones you'll hear most, and what puts a hill on each.</p>
<h2>Munros</h2>
<p>Scottish mountains over 3,000 feet (914.4 m), named after Sir Hugh Munro, who published the first table in 1891. The Scottish Mountaineering Club maintains the list, which currently stands at 282. Climbing them all is "compleating" a round. <a href="/prints/ben-nevis/">Ben Nevis</a> is the highest; <a href="/prints/ben-lomond/">Ben Lomond</a> is the most southerly.</p>
<h2>Corbetts</h2>
<p>Scottish hills between 2,500 and 3,000 feet with a drop of at least 500 feet on all sides. That drop rule makes every Corbett a distinct hill. <a href="/prints/goatfell/">Goatfell</a> on Arran is one.</p>
<h2>Wainwrights</h2>
<p>The 214 fells described by Alfred Wainwright in his seven-volume <i>Pictorial Guide to the Lakeland Fells</i>. There is no height rule: the list is one man's choice, which is why 451-metre <a href="/prints/catbells/">Catbells</a> sits alongside <a href="/prints/scafell-pike/">Scafell Pike</a>.</p>
<h2>The Welsh 3000s</h2>
<p>The summits over 3,000 feet in Eryri, traditionally counted as fifteen and often linked in a single long day. They fall in three groups: the Snowdon massif, the Glyderau and the Carneddau. <a href="/prints/yr-wyddfa/">Yr Wyddfa</a>, <a href="/prints/tryfan/">Tryfan</a> and <a href="/prints/glyder-fawr/">Glyder Fawr</a> are all on it.</p>
<h2>The Three Peaks, twice over</h2>
<p>The <b>National Three Peaks</b> are the highest points of Scotland, England and Wales: Ben Nevis, Scafell Pike and Yr Wyddfa. The <b>Yorkshire Three Peaks</b> are <a href="/prints/pen-y-ghent/">Pen-y-ghent</a>, <a href="/prints/whernside/">Whernside</a> and <a href="/prints/ingleborough/">Ingleborough</a>, walked as a circuit of about 24 miles.</p>
<p><a class="btn" href="/prints/">Find your hill</a></p>` },
 { slug: 'what-to-write-on-a-summit-print', label: 'Guide · Personalising', title: 'What to write on a summit print', desc: 'Ideas for the personal line on a hill print: dates, firsts, proposals and in-jokes, with examples that fit in sixty characters.', html: `
<p class="lede">You get ${cfg.personalMax} characters beneath the grid reference. That's enough for a date and two names, or one good in-joke.</p>
<h2>The date and who was there</h2>
<p>The plain version is usually the best. <i>Summited 14 June 2026 · Anna &amp; Tom.</i> Write the month as a word: it reads better on a wall and nobody has to work out whether 06/07 is June or July.</p>
<h2>Firsts and lasts</h2>
<p><i>Our first Munro. Wainwright 214 of 214. Three Peaks, 23 hours 41 minutes.</i> If the print marks finishing a list, the number matters more than the date.</p>
<h2>The day itself</h2>
<p><i>No view whatsoever. Up before breakfast. She said yes at the trig point.</i> Whatever you still say to each other about that day is probably the line.</p>
<h2>For someone else</h2>
<p>For a birthday or retirement, name the person and the occasion: <i>Dad's 60th · Helvellyn by Striding Edge.</i> If you aren't sure of the exact date they climbed it, leave the date out. A wrong date on a wall is worse than none.</p>
<h2>Before you order</h2>
<ul><li>It's printed exactly as you type it, so check spellings, especially Gaelic and Welsh names.</li><li>Leave it blank if you'd rather. The print stands up without it.</li><li>If you spot a mistake after ordering, <a href="/help/#contact">tell us straight away</a>. We can change it until it goes to print.</li></ul>
<p><a class="btn" href="/prints/">Choose a print</a></p>` },
];

const legalName = cfg => cfg.legal?.tradingLine ? cfg.legal.tradingLine : '<mark>[Owner’s legal name and geographic address: required by law before the store takes orders]</mark>';
export const policies = cfg => [
 { slug: 'delivery-returns', label: 'Policy', title: 'Delivery & returns', desc: 'How and when prints are delivered, and what happens if something is wrong.', html: `
<h2>Delivery</h2>
<p>${cfg.shipping.leadTime}</p>
<ul><li>UK addresses only at present.</li><li>£${(cfg.shipping.flat / 100).toFixed(2)} per order; free when the order is £${cfg.shipping.freeOver / 100} or more.</li><li>Digital downloads are available from your order page as soon as checkout completes. No delivery charge applies.</li></ul>
<h2>Changes and cancellations</h2>
<p>You can change or cancel an order free of charge until it goes to print. <a href="/help/#contact">Contact us</a> with your order reference.</p>
<h2>Returns</h2>
<p>Every print is made to your specification: your choice of hill, view, colourway and personal line. Under the Consumer Contracts Regulations 2013, the 14-day right to cancel does not apply to goods made to the consumer's specifications or clearly personalised, so we can't accept returns for a change of mind once printing has started.</p>
<p>Digital files are supplied immediately. By downloading the file you agree that the 14-day cancellation period ends at that point.</p>
<h2>If something is wrong</h2>
<p>Your rights under the Consumer Rights Act 2015 are not affected by any of the above. If a print arrives damaged, faulty, or not as described, tell us within 30 days with a photo and we will reprint it at our cost or refund you in full, whichever you prefer. You will not be asked to pay to send it back.</p>` },
 { slug: 'privacy', label: 'Policy', title: 'Privacy', desc: 'What personal data Trig & Tarn collects, why, and who it is shared with.', html: `
<p class="lede">We collect what we need to make and deliver your order, and nothing for advertising.</p>
<h2>Who is responsible</h2><p>${legalName(cfg)} is the data controller. Contact: <a href="/help/#contact">the help form</a>.</p>
<h2>What we collect and why</h2>
<ul><li><b>Orders:</b> name, email, delivery address, what you ordered and the personal line you typed. Used to fulfil the contract with you and kept for six years for tax records.</li>
<li><b>Support messages:</b> your email and what you write, kept for two years.</li>
<li><b>Visit statistics:</b> page viewed, referring site and campaign tags. We do not use cookies or store anything on your device for this. Your IP address is combined with a random value that is deleted every day to make an anonymous daily visitor number; the IP address itself is never stored.</li>
<li><b>Your basket</b> is stored in your own browser so it survives a page reload. It is strictly necessary for the shop to work and is never sent to us until you check out.</li></ul>
<h2>Who we share it with</h2>
<ul><li>Our hosting provider (Cloudflare), which serves the site and stores order records.</li><li>Our payment processor (Stripe), when payments are enabled. We never see or store card details.</li><li>Our print partner, who receives your name and delivery address in order to post your print.</li></ul>
<p>We do not sell personal data or use it for advertising.</p>
<h2>Your rights</h2><p>You can ask for a copy of your data, for it to be corrected or deleted, or object to how we use it. Contact us through the help form. You can also complain to the Information Commissioner's Office at ico.org.uk.</p>` },
 { slug: 'terms', label: 'Policy', title: 'Terms of sale', desc: 'The terms on which Trig & Tarn sells prints and digital files.', html: `
<p>These terms apply to orders placed on this site. The seller is ${legalName(cfg)}.</p>
<h2>Orders</h2><p>Your order is an offer to buy. A contract is formed when we confirm payment. Prices are in pounds sterling and are shown in full before you pay${cfg.legal?.vat ? '' : '; no VAT is charged'}.</p>
<h2>Made to order</h2><p>Prints are produced individually to your specification. Colours on screen vary between devices, and small differences between the on-screen preview and the print are normal.</p>
<h2>Digital files</h2><p>Digital downloads are licensed for your personal, non-commercial use. You may print them for yourself or as a gift. You may not resell the file or prints made from it.</p>
<h2>Artwork</h2><p>The drawings are artwork, not maps for navigation. Do not rely on them in the hills.</p>
<h2>Cancellations, returns and faults</h2><p>See <a href="/delivery-returns/">Delivery &amp; returns</a>. Nothing in these terms limits your statutory rights.</p>
<h2>Law</h2><p>These terms are governed by the law of England and Wales, without affecting the rights of consumers living elsewhere in the UK.</p>` },
 { slug: 'credits', label: 'Colophon', title: 'Data credits', desc: 'Sources and licences for the elevation data, hill data and typefaces used by Trig & Tarn.', html: `
<h2>Elevation data</h2>
<p>Terrain is sampled from the Terrain Tiles dataset hosted on the Registry of Open Data on AWS, originally assembled by Mapzen. For Britain and Ireland the underlying sources include:</p>
<ul><li>SRTM elevation data courtesy of NASA and the U.S. Geological Survey.</li><li>EU-DEM, produced using Copernicus data and information funded by the European Union.</li><li>Other national datasets listed in the Terrain Tiles attribution notice.</li></ul>
<h2>Hill names, heights and positions</h2><p>Compiled by us and checked against published values. Grid references are calculated from coordinates.</p>
<h2>Typefaces</h2><p>Fraunces, Hanken Grotesk and IBM Plex Mono, all under the SIL Open Font License and served from this site.</p>` },
];
