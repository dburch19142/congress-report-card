# Congress Report Card

[![Nightly data update](https://github.com/dburch19142/congress-report-card/actions/workflows/update-data.yml/badge.svg)](https://github.com/dburch19142/congress-report-card/actions/workflows/update-data.yml)
[![Deploy site to GitHub Pages](https://github.com/dburch19142/congress-report-card/actions/workflows/pages.yml/badge.svg)](https://github.com/dburch19142/congress-report-card/actions/workflows/pages.yml)

A static website that gives every current U.S. Representative and Senator a letter grade for the
current Congress (119th, 2025–2027; the site moves to the 120th on its own once its votes are posted in January 2027). Grades are based on:

| Component        | Default weight | Measure                                                             |
|------------------|---------------:|---------------------------------------------------------------------|
| Vote attendance  | 40%            | % of roll-call votes cast (100% → 100 pts, ≤85% → 0 pts)            |
| Bills written    | 35%            | Sponsored bills, weighted by progress; chamber rank mapped to 50–100 (average = 75, a C) |
| Bills supported  | 25%            | Cosponsored bills; chamber rank mapped to 50–100 (average = 75, a C) |

Visitors can change the weights with the **Adjust grading** panel. All grading rules are in the
`GRADING` object at the top of `site/app.js`.

## Build the data

Requires Python 3.9+ (standard library only).

1. Get a free Congress.gov API key at https://api.congress.gov/sign-up/
2. Run:

   ```powershell
   $env:CONGRESS_API_KEY = "your_key"
   python build_data.py
   ```

   The first full run makes about 1,500 API calls and takes around 20–30 minutes. Responses are
   cached in `.cache/`, so if a run is interrupted, rerunning picks up where it left off. Delete
   `.cache/` to fetch fresh bill data.

   Without a key, `python build_data.py --no-bills` builds attendance-only grades.

The ZIP code search uses `site/data/zips.js`, which lists the congressional district(s) for each
ZIP code. District lines don't change during a Congress, so it isn't part of the nightly update.
Rebuild it with `python build_zips.py` when a new Congress starts.

## View the site

`site/` is plain HTML/CSS/JS with no build step. Open `site/index.html` directly, or serve it:

```powershell
python -m http.server 8000 --directory site
```

The member pages (`site/members/`), grade badges (`site/badges/`), state pages (`site/states/`),
articles (`site/articles/`) and `site/sitemap.xml` are generated from the data and are not
committed. Build them before previewing locally:

```powershell
python build_pages.py
```

Both deploy workflows run this step, so the published pages always match the nightly data.
`build_pages.py` repeats the grading rules from `site/app.js`; change both together. A smoke test
checks that they agree.

The site is published with GitHub Pages: `.github/workflows/pages.yml` deploys `site/` on every
push to `main`.

The data refreshes automatically: `.github/workflows/update-data.yml` runs every night at
09:00 UTC, rebuilds `site/data/members.js` using the `CONGRESS_API_KEY` repository secret, commits
it and redeploys the site. It can also be run by hand from the repo's **Actions** tab
(**Nightly data update → Run workflow**). If more than 5% of members fail to load, the build stops
and the site keeps the previous day's data.

## Articles

Each file in `articles/` is one article: a JSON header in an HTML comment (`title`,
`description`, `date` and `order`, which sets the order among articles with the same date),
then the article body as HTML. `build_pages.py` wraps it in the site's header and footer, lists it
on `articles/`, and adds it to the sitemap. Write `[[Member Name]]` with the name exactly as it is
in `members.js` to link to that member's page; if the member has left Congress it becomes plain
text. Articles quote figures as of their date and are not updated with the nightly data. The list
of articles is also written to `articles/articles.json` for the mobile app.

## Member write-ups

Each file in `writeups/` adds a short hand-written paragraph to one member page, under the
heading "What stands out". Name the file with the member's ID (the same ID as the page, for
example `writeups/W000788.html`). It starts with a JSON header in an HTML comment (`name` and
`written`, a date) and then the paragraphs as HTML. Members without a file get no write-up.
Write-ups are not updated with the nightly data, so keep exact figures to a minimum.

## Weekly digest and email sign-up

Every Saturday the nightly job also runs `build_digest.py`. It compares the new data with
`digest_snapshot.json` (the data as of the last digest) and writes `site/digest/index.html` and
`site/digest/feed.xml`: roll calls held, who missed the most votes, grade changes, new laws,
arrivals and departures. `python build_digest.py --force` builds one on any day.

The email is sent by hand through MailerLite:

1. Open `https://congressreportcard.org/digest/?send`.
2. Press **Copy subject** and **Copy digest**, and paste them into a new MailerLite campaign.
3. Send it to the subscriber group.

The sign-up box on the home page and the digest page is hidden until a MailerLite form is set in
`site/signup.js`.

## Visitor counts

Visits are counted by [GoatCounter](https://www.goatcounter.com), which uses no cookies. The site
code is set in `GOATCOUNTER_CODE` in `site/analytics.js`; while it is empty nothing is counted.
The numbers are on the GoatCounter dashboard at `https://<code>.goatcounter.com`.

`https://congressreportcard.org/tiktok` is a short link for the TikTok profile. It forwards to the
home page with `utm_source=tiktok`, so those visits are listed under Referrers as "tiktok".

## Ads

Every page has the Google AdSense snippet in its `<head>`. The publisher ID appears in the four
hand-written pages in `site/` and in `ADSENSE_PUBLISHER` in `build_pages.py`, which also writes
`ads.txt` at deploy time. Ads only show once AdSense has approved the site. After approval:

1. Create a responsive display ad unit in AdSense and put its ID in `AD_SLOTS` in `site/ads.js`.
   The pages have fixed slots (`<div class="ad-slot">`) on the home page, member pages, the
   methodology page and the weekly digest. A slot stays empty until its ID is set.
2. In AdSense, open **Privacy & messaging → European regulations** and create the consent
   message. Google shows it to visitors in Europe through the same script.
3. In AdSense, open **Brand safety → Content → Blocking controls → Sensitive categories** and
   block **Politics**, so ads don't make the grades look biased.

## Facebook Reel

`reel/` holds a 22-second vertical video (1080×1920) that advertises the site. `reel/reel.html` is
the animation; open it in a browser to preview it. To build the MP4:

```powershell
pip install imageio-ffmpeg numpy
npm install
python reel/make_reel.py
```

This counts the numbers shown in the video from `site/data/members.js`, writes the background
music (`reel/make_music.py` synthesizes it, so there is nothing to license) and saves
`reel/congress-report-card-reel.mp4`, plus `reel/congress-report-card-tiktok.mp4`, a TikTok version
laid out around TikTok's buttons that shows the `congressreportcard.org/tiktok` short link. The
videos and the music file are not committed. Run it again after a data update to refresh the
numbers.

## Load test (JMeter)

`tests/congress-report-card.jmx` is an [Apache JMeter](https://jmeter.apache.org) 5.6 test plan for
the live site. It needs Java 8 or later. To run it and write an HTML report:

```powershell
jmeter -n -t tests/congress-report-card.jmx -l results.jtl -e -o jmeter-report
```

Delete `results.jtl` and `jmeter-report/` before running again; JMeter won't overwrite them. The
plan runs three stages in order:

1. **Setup** reads the member IDs from `/sitemap.xml`, so the test follows the current roster.
2. **Smoke checks** run once: `robots.txt`, the digest RSS feed, a grade badge, the `/tiktok` short
   link, a 404 for an unknown page, and the `http` → `https` and `www` → bare-domain redirects.
3. **Visitors** open the home page and 1 to 3 random member pages, and sometimes the methodology,
   digest, privacy and contact pages. A page fails if its title is wrong or it takes too long with
   its CSS, scripts and images.

Only files from the site's own domain are downloaded, so the test sends no traffic to the ads,
visitor counter or email sign-up scripts. The defaults are light because the site is on GitHub
Pages. Change them with `-J`:

| Setting    | Default                  | Meaning                                                                 |
|------------|--------------------------|-------------------------------------------------------------------------|
| `users`    | 5                        | Concurrent visitors                                                     |
| `rampup`   | 30                       | Seconds to reach full load                                              |
| `duration` | 120                      | Seconds the load runs for                                               |
| `think`    | 1000                     | Shortest pause between pages, in ms; up to 3 seconds is added at random |
| `maxms`    | 5000                     | A page slower than this, in ms, fails                                   |
| `allpages` | 0 (off)                  | Threads that request every page in the sitemap once                     |
| `host`     | `congressreportcard.org` | Site to test                                                            |
| `port`     | none                     | Port, for a local copy                                                  |
| `protocol` | `https`                  | `http` for a local copy                                                 |

To check every page in the sitemap once, without the visitor load:

```powershell
jmeter -n -t tests/congress-report-card.jmx -Jallpages=3 -Jusers=0 -l results-all-pages.jtl -e -o jmeter-report-all-pages
```

For heavier load, test a local copy instead of the live site (the redirect checks are skipped):

```powershell
python -m http.server 8000 --directory site
jmeter -n -t tests/congress-report-card.jmx -Jprotocol=http -Jhost=localhost -Jport=8000 -Jusers=50 -l results.jtl
```

## Ask a question about a member

`ask.py` answers plain-English questions from the same data, using Claude:

```powershell
pip install -r evals/requirements.txt
$env:ANTHROPIC_API_KEY = "your_key"
python ask.py "Which Georgia representative has missed the most votes?"
```

Claude never sees the data file. It gets three lookup tools and answers only from what they
return. It is a command-line tool and is not part of the public site, which has nowhere safe
to keep an API key.

`evals/` tests it with 62 questions: facts, rankings, questions the data cannot answer, and
attempts to get an opinion or override its rules. See [evals/README.md](evals/README.md).
The **AI evaluation** workflow runs the free checks on every change and the full evaluation
when started by hand.

## Data sources

- Roster: [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators)
- Votes: [Voteview](https://voteview.com) roll-call files
- Legislation: [Congress.gov API](https://api.congress.gov)
- Photos: [unitedstates/images](https://github.com/unitedstates/images)
- ZIP code districts: [Census Bureau relationship files](https://www.census.gov/geographies/reference-files/time-series/geo/relationship-files.html)

## Known limitations

- About 15% of ZIP codes cross a district line. The site shows every House member for those ZIP
  codes and links to the House's street-address lookup. ZIP codes used only for PO boxes or a
  single building aren't in the Census data.
- Bill progress comes from each bill's *latest action* text, so it is an approximation.
- Members who joined mid-Congress are labeled "Partial term"; their bill percentiles cover less time.
- Voteview doesn't count votes the Speaker skips by custom, and delegates are counted only on the
  votes they are allowed to cast.
