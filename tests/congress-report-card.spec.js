// @ts-check
// Smoke tests for congressreportcard.org, converted from congress-report-card.side.
const { test, expect } = require('@playwright/test');

const GRADE_ORDER = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', '—'];

// Each test gets a fresh browser context, so localStorage is empty and the
// site starts from the default grading weights.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#grid .member').first()).toBeAttached();
});

const memberCount = (page) => page.evaluate(() => window.REPORT_DATA.members.length);

async function gridGrades(page) {
  return (await page.locator('#grid .member .grade').allTextContents()).map((t) => t.trim());
}

function expectSorted(values, compare) {
  expect(values.length).toBeGreaterThan(1);
  const outOfOrder = values.findIndex((v, i) => i > 0 && compare(values[i - 1], v) > 0);
  expect(outOfOrder, `item ${outOfOrder} is out of order: ${values[outOfOrder - 1]} then ${values[outOfOrder]}`).toBe(-1);
}

async function expectBestGradeFirst(page) {
  const ranks = (await gridGrades(page)).map((g) => GRADE_ORDER.indexOf(g));
  expectSorted(ranks, (a, b) => a - b);
}

test('01 Home page loads', async ({ page }) => {
  const total = await memberCount(page);

  await expect(page).toHaveTitle('Congress Report Card');
  await expect(page.locator('h1')).toHaveText('Congress Report Card');
  await expect(page.locator('#congress-label')).toBeAttached();

  // Every member is listed by default
  await expect(page.locator('#count')).toHaveText(`${total} of ${total} members`);
  await expect(page.locator('#grid .member')).toHaveCount(total);

  await expect(page.locator('#chamber option:checked')).toHaveText('Both chambers');
  await expect(page.locator('#state option:checked')).toHaveText('All states');
  await expect(page.locator('#party option:checked')).toHaveText('All parties');
  await expect(page.locator('#sort option:checked')).toHaveText('Sort: highest grade');

  for (const letter of ['A', 'B', 'C', 'D', 'F']) {
    await expect(page.locator(`#summary button[data-g='${letter}']`)).toBeAttached();
  }

  // Bill data is loaded, so the warning is hidden
  await expect(page.locator('#notice')).toBeHidden();

  // State list has one entry per state/territory, plus "All states"
  const stateCount = await page.evaluate(() => new Set(window.REPORT_DATA.members.map((m) => m.state)).size);
  await expect(page.locator('#state option')).toHaveCount(stateCount + 1);
});

test('02 Search by name and state', async ({ page }) => {
  const total = await memberCount(page);
  const count = page.locator('#count');
  const search = page.locator('#q');

  const senator = await page.evaluate(() => window.REPORT_DATA.members.find((m) => m.chamber === 'Senate').name);
  await search.fill(senator);
  await expect(page.locator('#grid .member').first().locator('.name')).toHaveText(senator);
  const matches = await page.evaluate(
    (q) => window.REPORT_DATA.members.filter((m) => m.name.toLowerCase().includes(q)).length,
    senator.toLowerCase());
  await expect(count).toHaveText(`${matches} of ${total} members`);

  await search.fill('Ohio');
  const ohio = await page.evaluate(
    () => window.REPORT_DATA.members.filter((m) => m.state === 'OH' || m.name.toLowerCase().includes('ohio')).length);
  await expect(count).toHaveText(`${ohio} of ${total} members`);
  await expect(page.locator('#grid .member').filter({ hasNotText: /· OH/ })).toHaveCount(0);

  // Nonsense search returns nothing
  await search.fill('zzqqxxnomatch');
  await expect(count).toHaveText(`0 of ${total} members`);
  await expect(page.locator('#grid .member')).toHaveCount(0);

  await search.fill('');
  await expect(count).toHaveText(`${total} of ${total} members`);
});

test('03 Chamber, state and party filters', async ({ page }) => {
  const total = await memberCount(page);
  const count = page.locator('#count');
  const cards = page.locator('#grid .member');
  const countWhere = (filter) => page.evaluate(
    (f) => window.REPORT_DATA.members.filter((m) => Object.entries(f).every(([k, v]) => m[k] === v)).length,
    filter);

  await page.locator('#chamber').selectOption({ label: 'Senate' });
  await expect(count).toHaveText(`${await countWhere({ chamber: 'Senate' })} of ${total} members`);
  await expect(cards.filter({ hasNotText: /Senator ·/ })).toHaveCount(0);

  await page.locator('#chamber').selectOption({ label: 'House' });
  await expect(count).toHaveText(`${await countWhere({ chamber: 'House' })} of ${total} members`);
  await expect(cards.filter({ hasText: /Senator ·/ })).toHaveCount(0);

  await page.locator('#chamber').selectOption({ label: 'Both chambers' });
  await page.locator('#state').selectOption({ label: 'Ohio' });
  await expect(count).toHaveText(`${await countWhere({ state: 'OH' })} of ${total} members`);

  await page.locator('#state').selectOption({ label: 'All states' });
  await page.locator('#party').selectOption({ label: 'Independent' });
  await expect(count).toHaveText(`${await countWhere({ party: 'Independent' })} of ${total} members`);
  await expect(cards.filter({ hasNot: page.locator('.party-I') })).toHaveCount(0);

  // Filters combine
  await page.locator('#party').selectOption({ label: 'Republican' });
  await page.locator('#chamber').selectOption({ label: 'Senate' });
  await expect(count).toHaveText(
    `${await countWhere({ party: 'Republican', chamber: 'Senate' })} of ${total} members`);
});

test('04 Sort orders', async ({ page }) => {
  const sort = page.locator('#sort');

  // Default sort: best grade first
  await expectBestGradeFirst(page);

  await sort.selectOption({ label: 'Sort: lowest grade' });
  const ranks = (await gridGrades(page)).map((g) => GRADE_ORDER.indexOf(g));
  expectSorted(ranks, (a, b) => b - a);

  // Lowest attendance first
  await sort.selectOption({ label: 'Sort: most votes missed' });
  const attendance = (await page.locator('#grid .member').allTextContents()).map((text) => {
    const m = text.match(/([\d.]+)% of votes/);
    return m ? Number(m[1]) : 200;
  });
  expectSorted(attendance, (a, b) => a - b);

  // Compared in the browser so the collation matches the site's own sort
  await sort.selectOption({ label: 'Sort: name' });
  const misplaced = await page.evaluate(() => {
    const last = Object.fromEntries(window.REPORT_DATA.members.map((m) => [m.id, m.last]));
    const names = [...document.querySelectorAll('#grid .member')].map((e) => last[e.dataset.id]);
    const i = names.findIndex((v, n) => n > 0 && names[n - 1].localeCompare(v) > 0);
    return i === -1 ? null : `${names[i - 1]} then ${names[i]}`;
  });
  expect(misplaced, 'names out of order').toBeNull();
});

test('05 Grade distribution filter', async ({ page }) => {
  const total = await memberCount(page);
  const count = page.locator('#count');
  const aButton = page.locator("#summary button[data-g='A']");
  const fButton = page.locator("#summary button[data-g='F']");

  await expect(aButton).toHaveAttribute('aria-pressed', 'false');
  await aButton.click();
  await expect(aButton).toHaveAttribute('aria-pressed', 'true');

  const aCount = await page.locator('#grid .member').count();
  await expect(count).toHaveText(`${aCount} of ${total} members · showing A grades`);
  expect((await gridGrades(page)).filter((g) => !g.startsWith('A'))).toEqual([]);

  // Switching letters replaces the filter
  await fButton.click();
  await expect(aButton).toHaveAttribute('aria-pressed', 'false');
  await expect(fButton).toHaveAttribute('aria-pressed', 'true');
  expect((await gridGrades(page)).filter((g) => g !== 'F')).toEqual([]);

  // Clicking again clears the filter
  await fButton.click();
  await expect(count).toHaveText(`${total} of ${total} members`);

  // Bar totals add up to the graded members
  const barTotal = (await page.locator('#summary .n').allTextContents())
    .reduce((sum, text) => sum + parseInt(text, 10), 0);
  expect(barTotal).toBe(await page.locator('#grid .grade:not(.g-—)').count());
});

test('06 Member detail card', async ({ page }) => {
  const card = page.locator('#card');
  const first = page.locator('#grid .member').first();
  const memberId = await first.getAttribute('data-id');
  const memberName = (await first.locator('.name').innerText()).trim();
  const memberGrade = (await first.locator('.grade').innerText()).trim();

  await first.click();
  await expect(card).toBeVisible();
  await expect(page.locator('#card-name')).toHaveText(memberName);
  // Card grade matches the list
  await expect(card.locator('.card-head .grade')).toHaveText(memberGrade);

  // Attendance, bills written, bills supported
  await expect(card.locator('.subject')).toHaveCount(3);
  await expect(card.locator('.subject').first().locator('h3')).toHaveText('Vote attendance 40% of grade');
  await expect(card.locator(`a[href='https://www.congress.gov/member/${memberId}']`)).toBeAttached();

  // URL links to the open card
  await expect(page).toHaveURL(new RegExp(`#${memberId}$`));

  await card.locator('.close').click();
  await expect(card).toBeHidden();
  // The hash is cleared by the dialog's close event, which fires just after it hides
  await expect(page).not.toHaveURL(/#/);

  // Escape closes the card
  await page.locator('#grid .member').nth(1).click();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  // Deep link opens the card on load. The query string forces a full page
  // load; changing only the hash would not rerun the site's startup code.
  await page.goto(`/?deeplink#${memberId}`);
  await expect(card).toBeVisible();
  await expect(page.locator('#card-name')).toHaveText(memberName);
});

test('07 Adjust grading weights', async ({ page }) => {
  const panel = page.locator('#weights');
  const button = page.locator('#weights-btn');
  const card = page.locator('#card');

  await expect(panel).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(panel).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');

  await expect(page.locator('#wv-attendance')).toHaveText('40');
  await expect(page.locator('#wv-sponsored')).toHaveText('35');
  await expect(page.locator('#wv-cosponsored')).toHaveText('25');

  // Grade on attendance only
  await page.locator('#w-attendance').fill('100');
  await page.locator('#w-sponsored').fill('0');
  await page.locator('#w-cosponsored').fill('0');
  await expect(page.locator('#wv-attendance')).toHaveText('100');
  await expect(page.locator('#wv-sponsored')).toHaveText('0');
  expect(await page.evaluate(() => localStorage.getItem('rc-weights')))
    .toBe('{"attendance":100,"sponsored":0,"cosponsored":0}');

  // Weights survive a reload
  await page.reload();
  await expect(page.locator('#grid .member').first()).toBeAttached();
  await expect(page.locator('#w-attendance')).toHaveValue('100');
  await expect(page.locator('#w-cosponsored')).toHaveValue('0');

  await page.locator('#grid .member').first().click();
  await expect(card).toBeVisible();
  await expect(card.locator('.subject').first().locator('.tag')).toHaveText('100% of grade');
  await card.locator('.close').click();
  await expect(card).toBeHidden();

  // Moving one slider rebalances the other two so the total stays 100
  await button.click();
  await page.locator('#w-sponsored').fill('50');
  await expect(page.locator('#w-attendance')).toHaveValue('50');
  await expect(page.locator('#w-cosponsored')).toHaveValue('0');
  await page.locator('#w-cosponsored').fill('20');
  await expect(page.locator('#wv-attendance')).toHaveText('40');
  await expect(page.locator('#wv-sponsored')).toHaveText('40');
  await expect(page.locator('#wv-cosponsored')).toHaveText('20');
  expect(await page.evaluate(() => localStorage.getItem('rc-weights')))
    .toBe('{"attendance":40,"sponsored":40,"cosponsored":20}');

  await page.locator('#reset-weights').click();
  await expect(page.locator('#wv-attendance')).toHaveText('40');
  await expect(page.locator('#w-sponsored')).toHaveValue('35');
  await expect(page.locator('#w-cosponsored')).toHaveValue('25');
  // Grades are back after reset
  await expectBestGradeFirst(page);
});

test('08 Methodology and sources', async ({ page }) => {
  const method = page.locator('#methodology');

  await expect(method.locator('h2')).toHaveText('How grades are calculated');
  await expect(method.locator('h3')).toHaveText(
    ['Vote attendance', 'Bills written', 'Bills supported', 'Letter grade']);

  for (const url of ['https://github.com/unitedstates/congress-legislators', 'https://voteview.com', 'https://api.congress.gov']) {
    await expect(method.locator(`a[href='${url}']`)).toBeAttached();
  }

  // Data timestamp is shown
  await expect(page.locator('#generated')).toHaveText(/^Updated \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\.$/);

  // Nightly update ran within the last 3 days
  const generated = await page.evaluate(() => window.REPORT_DATA.generated);
  const ageDays = (Date.now() - Date.parse(generated.replace(' UTC', 'Z').replace(' ', 'T'))) / 86400000;
  expect(ageDays, `data was generated ${generated}`).toBeLessThan(3);
});

test('09 Data integrity', async ({ page }) => {
  const data = await page.evaluate(() => window.REPORT_DATA);
  const members = data.members;
  const senate = members.filter((m) => m.chamber === 'Senate');
  const house = members.filter((m) => m.chamber === 'House');
  // IDs of the members that fail a check, so a failure names them
  const failing = (ok) => members.filter((m) => !ok(m)).map((m) => m.id);

  // 535 voting members + 6 delegates, allowing for vacancies
  expect(members.length).toBeGreaterThanOrEqual(530);
  expect(members.length).toBeLessThanOrEqual(541);
  expect(senate.length).toBeGreaterThanOrEqual(95);
  expect(senate.length).toBeLessThanOrEqual(100);
  expect(house.length).toBeGreaterThanOrEqual(430);
  expect(house.length).toBeLessThanOrEqual(441);

  // No state has more than two senators
  const perState = {};
  senate.forEach((m) => { perState[m.state] = (perState[m.state] || 0) + 1; });
  expect(Object.entries(perState).filter(([, n]) => n > 2)).toEqual([]);

  expect(new Set(members.map((m) => m.id)).size).toBe(members.length);

  // Every member has a valid ID, name, chamber, party and state
  expect(failing((m) => /^[A-Z]\d{6}$/.test(m.id) && m.name && m.last &&
    ['House', 'Senate'].includes(m.chamber) &&
    ['Democrat', 'Republican', 'Independent'].includes(m.party) &&
    /^[A-Z]{2}$/.test(m.state))).toEqual([]);

  // Vote counts are consistent
  expect(failing((m) => m.votes.eligible >= 0 && m.votes.missed >= 0 &&
    m.votes.missed <= m.votes.eligible && m.votes.eligible <= m.votes.chamberTotal)).toEqual([]);
  expect(failing((m) => m.attendance === null || (m.attendance >= 0 && m.attendance <= 1))).toEqual([]);

  // Bill data is loaded for everyone
  expect(data.hasBills).toBeTruthy();
  expect(failing((m) => m.bills && m.bills.sponsored >= 0 && m.bills.cosponsored >= 0)).toEqual([]);

  // Every notable-bill link goes to congress.gov
  const notableUrls = members.flatMap((m) => (m.bills ? m.bills.notable : [])).map((n) => n.url);
  expect(notableUrls.filter((url) => !/^https:\/\/www\.congress\.gov\//.test(url))).toEqual([]);

  // With default weights everyone who could vote gets a real letter grade; new members with
  // no roll calls yet show a dash, and most members must have a grade
  expect(failing((m) => (m.votes.eligible ? GRADE_ORDER.slice(0, -1).includes(m.grade) : m.grade === '—'))).toEqual([]);
  expect(failing((m) => (m.votes.eligible ? m.score >= 0 && m.score <= 100 : m.score === null))).toEqual([]);
  expect(members.filter((m) => m.votes.eligible).length).toBeGreaterThan(members.length / 2);
});

test('10 More interactions', async ({ page }) => {
  const total = await memberCount(page);
  const count = page.locator('#count');
  const cards = page.locator('#grid .member');
  const card = page.locator('#card');

  // A state abbreviation matches that state.
  // Same rule as the site: name, state abbreviation or state name
  await page.locator('#q').fill('oh');
  const ohMatches = await page.evaluate(() => window.REPORT_DATA.members.filter((m) =>
    m.state === 'OH' || m.name.toLowerCase().includes('oh') ||
    (STATES[m.state] || '').toLowerCase().includes('oh')).length);
  await expect(count).toHaveText(`${ohMatches} of ${total} members`);

  await page.locator('#q').fill('');
  await expect(count).toHaveText(`${total} of ${total} members`);

  // Every partial-term member, and only they, carry the Partial term tag
  const partial = await page.evaluate(() => window.REPORT_DATA.members.filter((m) => m.partial).length);
  await expect(cards.locator('.tag')).toHaveCount(partial);

  // Delegates from DC and the territories are labeled
  const delegates = await page.evaluate(() => window.REPORT_DATA.members.filter((m) => m.delegate).length);
  await expect(cards.filter({ hasText: /Delegate ·/ })).toHaveCount(delegates);

  // Clicking the backdrop outside the card closes it
  await cards.first().click();
  await expect(card).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(card).toBeHidden();

  await cards.first().click();
  await expect(card).toBeVisible();
  // Outside links open in a new tab with rel=noopener
  const unsafeLinks = await card.locator('.notable a').evaluateAll(
    (links) => links.filter((a) => a.target !== '_blank' || !a.rel.includes('noopener')).map((a) => a.href));
  expect(unsafeLinks).toEqual([]);
  // Bill progress shows all four stages
  await expect(card.locator('.stages div')).toHaveCount(4);
  await card.locator('.close').click();
  await expect(card).toBeHidden();

  // A deep link to an unknown member doesn't open a card or break the page
  await page.goto('/?bad#NOTAMEMBER');
  await expect(cards.first()).toBeAttached();
  await expect(card).toBeHidden();
  await expect(count).toHaveText(`${total} of ${total} members`);
});

test('12 Search by ZIP code', async ({ page }) => {
  const total = await memberCount(page);
  const count = page.locator('#count');
  const note = page.locator('#zip-note');
  const cards = page.locator('#grid .member');
  const search = page.locator('#q');

  await expect(note).toBeHidden();

  // A ZIP in one district: its representative and both senators
  await search.fill('10001');
  await expect(note).toHaveText('ZIP code 10001 is in NY-12.');
  const expected = await page.evaluate(() => window.REPORT_DATA.members.filter((m) =>
    m.state === 'NY' && (m.chamber === 'Senate' || m.district === 12)).length);
  await expect(count).toHaveText(`${expected} of ${total} members`);
  await expect(cards.filter({ hasText: /Senator · NY/ })).toHaveCount(2);
  await expect(cards.filter({ hasNotText: /Senator · NY|Rep\. · NY-12/ })).toHaveCount(0);

  // A ZIP split between districts lists each one and links to the address lookup
  await search.fill('43215');
  await expect(note).toContainText('covers parts of OH-15 and OH-3');
  await expect(note.locator("a[href='https://www.house.gov/representatives/find-your-representative']")).toBeAttached();
  await expect(cards.filter({ hasNotText: /Senator · OH|Rep\. · OH-(3|15)$/m })).toHaveCount(0);

  // ZIP+4 works, and other filters still apply
  await search.fill('43215-1234');
  await page.locator('#chamber').selectOption({ label: 'Senate' });
  await expect(cards).toHaveCount(2);
  await page.locator('#chamber').selectOption({ label: 'Both chambers' });

  await search.fill('432');
  await expect(note).toHaveText('Enter a 5-digit ZIP code to find your members of Congress.');
  await expect(cards).toHaveCount(0);

  await search.fill('00000');
  await expect(note).toContainText("ZIP code 00000 wasn't found.");
  await expect(cards).toHaveCount(0);

  // Clearing the search brings everyone back
  await search.fill('');
  await expect(note).toBeHidden();
  await expect(count).toHaveText(`${total} of ${total} members`);
});

test('13 Member page, share image and badge', async ({ page, request }) => {
  // What the home page says about the first few members
  const sample = await page.evaluate(() => window.REPORT_DATA.members.filter((m) => m.score !== null)
    .slice(0, 5).map((m) => ({ id: m.id, name: m.name, grade: m.grade })));

  // The member pages are graded by build_pages.py; they must agree with the home page
  for (const m of sample) {
    await page.goto(`/members/${m.id}.html`);
    await expect(page.locator('#member-name')).toHaveText(m.name);
    await expect(page.locator('.card-head .grade')).toHaveText(m.grade);
    const title = await page.title();
    expect(title.startsWith(`${m.name} (`), title).toBeTruthy();
    expect(title.endsWith(`: Grade ${m.grade} | Congress Report Card`), title).toBeTruthy();
  }

  const m = sample[0];
  await page.goto(`/members/${m.id}.html`);
  await expect(page.locator('.summary-text')).toContainText(`overall grade of ${m.grade}`);
  await expect(page.locator('.subject')).toHaveCount(3);
  await expect(page.locator(`link[rel=canonical]`)).toHaveAttribute(
    'href', `https://congressreportcard.org/members/${m.id}.html`);

  // The share image is drawn in the browser and can be downloaded
  await expect(page.locator('#share-preview')).toBeVisible();
  const size = await page.locator('#share-preview').evaluate((img) => img.decode().then(() => [img.naturalWidth, img.naturalHeight]));
  expect(size).toEqual([1200, 630]);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#share-download').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/-report-card\.png$/);

  // The tall version for TikTok is 1080 by 1920
  const [tall] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#share-download-tall').click(),
  ]);
  expect(tall.suggestedFilename()).toMatch(/-report-card-tall\.png$/);
  const png = require('fs').readFileSync(await tall.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);

  // The badge shows the same grade, and the embed code points at the live site
  const badge = await request.get(`/badges/${m.id}.svg`);
  expect(badge.ok()).toBeTruthy();
  expect(await badge.text()).toContain(`>${m.grade}</text>`);
  await expect(page.locator('#embed-code')).toHaveValue(new RegExp(
    `^<a href="https://congressreportcard\.org/members/${m.id}\.html"><img src="https://congressreportcard\.org/badges/${m.id}\.svg"`));

  // The home page card links to the member page
  await page.goto(`/?card#${m.id}`);
  await page.locator(`#card a[href='members/${m.id}.html']`).click();
  await expect(page.locator('#member-name')).toHaveText(m.name);
});

test('14 Methodology, privacy and contact pages', async ({ page, request }) => {
  const footer = page.locator('.site-footer nav a');
  await expect(footer).toHaveText(['All members', 'States', 'Articles', 'Weekly digest', 'Methodology', 'About',
    'Privacy policy', 'Terms', 'Contact']);

  await footer.filter({ hasText: 'Methodology' }).click();
  await expect(page.locator('h1')).toHaveText('How grades are calculated');
  await expect(page).toHaveTitle('How grades are calculated | Congress Report Card');

  await page.locator('.site-footer nav a', { hasText: 'Privacy policy' }).click();
  await expect(page.locator('h1')).toHaveText('Privacy policy');
  await expect(page.locator('main')).toContainText(/Last updated \w+ \d{1,2}, \d{4}/);
  await expect(page.locator('main')).toContainText('Google AdSense');
  await expect(page.locator("main a[href^='mailto:']")).toBeAttached();

  await page.locator('.site-footer nav a', { hasText: 'Contact' }).click();
  await expect(page.locator('h1')).toHaveText('Contact');
  await expect(page.locator("main a[href^='mailto:']")).toBeAttached();

  await page.locator('.site-footer nav a', { hasText: 'All members' }).click();
  await expect(page.locator('#grid .member').first()).toBeAttached();

  // The short link for the TikTok profile lands on the home page, tagged for the visitor counter
  await page.goto('/tiktok/');
  await expect(page).toHaveURL(/\/\?utm_source=tiktok$/);
  await expect(page.locator('#grid .member').first()).toBeAttached();

  // The browser tab shows the flag icon
  await expect(page.locator("link[rel='icon'][type='image/svg+xml']")).toHaveAttribute('href', 'favicon.svg');
  for (const icon of ['/favicon.svg', '/favicon.png', '/favicon.ico', '/apple-touch-icon.png']) {
    expect((await request.get(icon)).ok(), icon).toBeTruthy();
  }

  // Search engines: robots.txt points at a sitemap listing every member page
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://congressreportcard.org/sitemap.xml');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const total = await memberCount(page);
  expect(sitemap.match(/\/members\/[A-Z]\d{6}\.html<\/loc>/g)).toHaveLength(total);
});

test('15 Weekly digest and email sign-up', async ({ page, request }) => {
  // The sign-up box shows only once a MailerLite form is configured in signup.js
  const configured = await page.evaluate(() => Boolean(SIGNUP.formAction || SIGNUP.pageUrl));
  const signup = page.locator('#signup');
  if (configured) {
    await expect(signup).toBeVisible();
    await expect(signup.locator("input[type='email'], a.button")).toBeVisible();
  } else {
    await expect(signup).toBeHidden();
  }

  await page.locator('.site-footer nav a', { hasText: 'Weekly digest' }).click();
  await expect(page.locator('h1')).toHaveText(/^Week ending \w+ \d{1,2}, \d{4}$/);
  await expect(page.locator('#digest h2').first()).toHaveText('Votes this week');
  // Links in the digest are absolute so they work when pasted into an email
  const relative = await page.locator('#digest a').evaluateAll(
    (links) => links.map((a) => a.getAttribute('href')).filter((h) => !/^https:\/\//.test(h)));
  expect(relative).toEqual([]);

  // The copy buttons for sending the email appear only with ?send
  await expect(page.locator('#send-tools')).toBeHidden();
  await page.goto('/digest/?send');
  await expect(page.locator('#send-tools')).toBeVisible();
  await expect(page.locator('#send-subject')).toHaveText(await page.locator('h1').innerText());

  const feed = await request.get('/digest/feed.xml');
  expect(feed.ok()).toBeTruthy();
  expect(await feed.text()).toContain('<title>Week ending ');

  // The digest is no more than 8 days old
  const ended = Date.parse((await page.locator('h1').innerText()).replace('Week ending ', '') + ' UTC');
  expect((Date.now() - ended) / 86400000).toBeLessThan(9);
});

test('16 Ad slots', async ({ page }) => {
  // Where ads may appear. The privacy and contact pages carry none.
  const expected = {
    '/': ['home'],
    '/methodology.html': ['page'],
    '/digest/': ['page'],
    '/privacy.html': [],
    '/contact.html': [],
  };
  const memberId = await page.evaluate(() => window.REPORT_DATA.members[0].id);
  expected[`/members/${memberId}.html`] = ['member'];

  for (const [path, slots] of Object.entries(expected)) {
    await page.goto(path);
    const found = await page.locator('.ad-slot').evaluateAll((els) => els.map((e) => e.dataset.ad));
    expect(found, path).toEqual(slots);
    if (!slots.length) continue;

    // A slot shows an ad only when its ad unit ID is set in ads.js; otherwise it stays empty
    const configured = await page.evaluate((name) => Boolean(AD_SLOTS[name]), slots[0]);
    const slot = page.locator('.ad-slot');
    if (configured) {
      await expect(slot.locator('ins.adsbygoogle')).toHaveAttribute('data-ad-client', 'ca-pub-7873162278456307');
      await expect(slot.locator('.ad-label')).toHaveText('Advertisement');
    } else {
      await expect(slot).toBeEmpty();
    }
  }
});

test('17 Main menu, state pages, articles, about and terms', async ({ page, request }) => {
  const menu = page.locator('.topnav a');
  await expect(menu).toHaveText(['Members', 'States', 'Articles', 'Methodology', 'About']);

  // States: every state ranked, each with a page listing its members
  await menu.filter({ hasText: 'States' }).click();
  await expect(page.locator('h1')).toHaveText('Report cards by state');
  await expect(page.locator('main tbody tr')).toHaveCount(50);
  await page.locator('main tbody a', { hasText: 'Ohio' }).click();
  await expect(page.locator('h1')).toHaveText('Ohio');
  await expect(page.locator('main tbody tr').first().locator("a[href^='../members/']")).toBeAttached();

  // Member pages compare the member with their chamber and state
  await page.locator('main tbody a').first().click();
  await expect(page.locator('.compare h2')).toHaveText(/^How .+ compares$/);
  await expect(page.locator('.compare')).toContainText('See the whole delegation');

  // Articles: a list of articles, each a substantial page
  await page.locator('.topnav a', { hasText: 'Articles' }).click();
  await expect(page.locator('h1')).toHaveText('Articles');
  const articles = page.locator('.article-list li > a');
  expect(await articles.count()).toBeGreaterThanOrEqual(15);
  await articles.first().click();
  const words = (await page.locator('article').innerText()).split(/\s+/).length;
  expect(words).toBeGreaterThan(800);

  await page.locator('.topnav a', { hasText: 'About' }).click();
  await expect(page.locator('h1')).toHaveText('About Congress Report Card');
  await page.locator('.site-footer nav a', { hasText: 'Terms' }).click();
  await expect(page.locator('h1')).toHaveText('Terms of use');

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/states/oh.html</loc>');
  expect(sitemap).toContain('/articles/</loc>');
  expect(sitemap).toContain('/terms.html</loc>');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('11 Phone layout', async ({ page }) => {
    const card = page.locator('#card');

    // No horizontal scrolling at phone width
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await expect(page.locator('#q')).toBeVisible();
    await expect(page.locator('#weights-btn')).toBeVisible();
    await expect(page.locator('#grid .member').first().locator('.grade')).toBeVisible();

    // The member card fits on screen
    await page.locator('#grid .member').first().click();
    await expect(card).toBeVisible();
    const box = await card.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    await card.locator('.close').click();
    await expect(card).toBeHidden();
  });
});
