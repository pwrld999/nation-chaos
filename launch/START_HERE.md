# Sell the downloads this week

This folder is a ready-made set of digital products. Each one can be listed on a storefront that hosts the file and takes the payment for you, so you do not need the full store, a server, or a print supplier to make a first sale. Everything here can be done from a phone.

**Nothing has been published or sold.** Revenue so far is £0.

## What is here

| Folder | Product | Suggested price |
|---|---|---|
| 12 hill folders (`ben-nevis`, `yr-wyddfa`, `scafell-pike`, `helvellyn`, `catbells`, `pen-y-fan`, `ben-lomond`, `mam-tor`, `tryfan`, `blencathra`, `buachaille-etive-mor`, `suilven`) | One hill: 10 print-ready PDFs (2 drawings × 5 colourways) | £7 |
| `national-three-peaks` | Ben Nevis, Scafell Pike, Yr Wyddfa: 30 PDFs | £15 |
| `yorkshire-three-peaks` | Pen-y-ghent, Whernside, Ingleborough: 30 PDFs | £15 |
| `munros`, `wainwrights` | Tick-list poster: every hill on the list with a circle to fill in, 5 colourways | £7 |

In every product folder:

- `<name>.zip` is what the customer downloads. Upload it as the product file.
- `listing-1.jpg`, `listing-2.jpg`, `listing-3.jpg` are the listing pictures, in that order.
- `listing.txt` has the title, price, tags and description to paste.

`listings.csv` has the same text for every product in one sheet.

## Steps

### 1. Choose one storefront (10 minutes)

| | Monthly fee | Fee per sale | Brings its own buyers? |
|---|---|---|---|
| Payhip (free plan) | £0 | 5% plus card processing | No |
| Gumroad | £0 | 10% plus $0.50, plus card processing | Hardly |
| Etsy | £0 | $0.20 to list each item, then 6.5% plus about 4% + 20p processing | Yes: people search Etsy for prints |

Fees are from a web search on 2 January 2027 of third-party summaries, not from the sites themselves. **Check each site's own pricing page before you sign up.**

How to choose: Payhip or Gumroad cost nothing until something sells, which fits the no-spend rule. Etsy is the only one where strangers are already searching for "Ben Nevis print", but listing all 16 products would cost about £2.50, so that is your decision, not something to slip past the rule.

### 2. Open the account (15 minutes)

You need an email address and, to be paid, your own bank or PayPal details. Nobody else can or should enter those.

### 3. List the products (about 5 minutes each)

For each folder: new product → digital download → upload the zip → add the three pictures → paste title, price, description and tags from `listing.txt`. Start with `munros`, `wainwrights` and `national-three-peaks`: tick lists and the Three Peaks are what people already search for.

On a phone, open the file on GitHub, tap the download button, then upload it from your Files app.

### 4. Before you press publish

- **Name.** A web search found no shop or trade mark called "Trig & Tarn", but a web search is not a register search. Search "trig" and "tarn" on the UK IPO trade mark search first (free, 10 minutes). Details: `docs/OWNER_CHECKLIST.md`, step 2.
- **The two tick lists.** Their hill data was read from English Wikipedia, which reproduces the Database of British and Irish Hills. Wikipedia's text is under a share-alike licence (CC BY-SA 4.0); the credit is printed on the poster, but whether share-alike reaches a poster made from a list of facts is a legal question that has not been settled here. The clean fix is to download the hill database's own file (CC BY) from hills-database.co.uk by hand and rebuild (`npm run lists`). Also search "Wainwright" and "Munro" on the UK IPO trade mark register before using them in a product title. If in doubt, list the hill prints first and hold these two back.
- **Tax.** Tell HMRC if your trading income passes £1,000 in a tax year. Selling digital files to buyers in the EU can create VAT obligations from the first sale unless the platform acts as the seller of record and handles it; check how the platform you choose deals with this, or limit sales to the UK. This is not tax advice.
- **Look at one file.** Open a PDF from a zip and, if you can, print one page at home. Nobody has seen these on paper yet.

### 5. Get people to see it

A listing nobody visits sells nothing. This is the part that decides whether any money is made, and it is the part only you can do.

- 30 pins with captions are in `marketing/pins/`, two short videos in `marketing/video/`, and a 30-day posting plan in `marketing/calendar.md`.
- Put the product link in each post. One post a day for a month is the experiment.
- Post in walking groups only where the group's rules allow selling.

## What to expect

There is no honest way to promise income from this. A new shop with no reviews and no audience usually sells nothing for the first weeks. A realistic first target is one sale to a stranger. `docs/VIABILITY.md` works through what £5,000 a month would take: roughly 380 orders a month, which needs tens of thousands of visitors. That is many months of steady posting away, if it happens at all.

## More products

On a computer with Node 22 and Playwright:

```sh
npm run build
node automation/listing-pack.mjs --all          # all 36 hills
node automation/listing-pack.mjs --only tryfan  # just one
```
