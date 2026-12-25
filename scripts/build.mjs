// Draws the profile images from live GitHub data. No packages needed.
// Live:   GITHUB_TOKEN=... node scripts/build.mjs
// Sample: node scripts/build.mjs sample.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const read = (p) => readFileSync(new URL(p, here));
const cfg = JSON.parse(read('config.json'));
const land = JSON.parse(read('land.json'));

// ---------- data ----------
async function fetchStats() {
  const query = `query($login:String!,$after:String){user(login:$login){
    contributionsCollection{contributionCalendar{totalContributions}}
    repositories(first:100,after:$after,privacy:PUBLIC,ownerAffiliations:OWNER){
      totalCount pageInfo{hasNextPage endCursor}
      nodes{name isFork homepageUrl pushedAt languages(first:20){edges{size node{name}}}}}}}`;
  const repos = [];
  let after = null, user;
  do {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { login: cfg.login, after } }),
    });
    const json = await res.json();
    if (!res.ok || json.errors || !json.data?.user) throw new Error(`GitHub API: ${res.status} ${JSON.stringify(json.errors ?? json.message)}`);
    user = json.data.user;
    repos.push(...user.repositories.nodes);
    after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (after);

  const own = repos.filter((r) => !r.isFork && r.name !== cfg.login);
  const yearAgo = Date.now() - 365 * 864e5;
  const sizes = {};
  for (const r of own) {
    if (Date.parse(r.pushedAt) < yearAgo || cfg.skipForLanguages.includes(r.name)) continue;
    for (const { size, node } of r.languages.edges) sizes[node.name] = (sizes[node.name] ?? 0) + size;
  }
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  const top = Object.entries(sizes).sort((a, b) => b[1] - a[1])[0];
  return {
    contributions: user.contributionsCollection.contributionCalendar.totalContributions,
    repos: user.repositories.totalCount,
    live: own.filter((r) => r.homepageUrl && !r.homepageUrl.includes('github.com')).length,
    language: top ? { name: top[0], share: Math.round((top[1] / total) * 100) } : null,
  };
}

// ---------- drawing ----------
const INK = '#1b1035', YELLOW = '#ffcf1a';
const TITLE = "'Title',Impact,sans-serif";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const text = (x, y, size, s, attrs = '') => `<text x="${x}" y="${y}" font-size="${size}" ${attrs}>${esc(s)}</text>`;
const n1 = (v) => +v.toFixed(1);
const face = (family, file, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${read(`fonts/${file}.woff2`).toString('base64')}) format('woff2')}`;
const FONTS = face('Title', 'title', 400) + face('Text', 'text', 400) + face('Text', 'bold', 700);
const MOTION = `.dot{animation:go 2.8s linear infinite}.ring{animation:ring 2s ease-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes go{to{stroke-dashoffset:-50}}@keyframes ring{from{transform:scale(.6);opacity:.5}to{transform:scale(1.7);opacity:0}}
@media (prefers-reduced-motion:reduce){.dot,.ring{animation:none}}`;
const svg = (w, h, label, body, css = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" font-family="'Text',system-ui,sans-serif"><style>${FONTS}${css}</style>${body}</svg>\n`;
const wrap = (s, max) => s.split(' ').reduce((lines, word) => {
  const last = lines[lines.length - 1];
  if (last && (last + ' ' + word).length > max) lines.push(word);
  else lines[lines.length - 1] = last ? last + ' ' + word : word;
  return lines;
}, ['']);

const HOME = { name: 'Mathura', lon: 77.7, lat: 27.5 };
const STOPS = [
  { name: 'London', lon: -0.1, lat: 51.5, color: '#1457ff', lift: 0.26, above: true },
  { name: 'Dubai', lon: 55.3, lat: 25.2, color: '#00875a', lift: 0.26, above: true },
  { name: 'Toronto', lon: -79.4, lat: 43.7, color: '#f0127c', lift: 0.4, above: true },
  { name: 'USA', lon: -98, lat: 37, color: '#7a2cff', lift: -0.22, above: false },
];

// k scales the 860px map, top is where it starts, f is the label size
function map(k, top, f) {
  const px = (p) => [n1((p.lon + 128) * 3.09 * k), n1((69 - p.lat) * 3.55 * k + top)];
  const [hx, hy] = px(HOME), r = f * 0.53, h = f * 1.76;
  let lines = '', marks = '';
  STOPS.forEach((s, i) => {
    const [x, y] = px(s);
    const cy = Math.min(hy, y) - (Math.abs(hx - x) * s.lift * (k < 1 && s.name === 'Toronto' ? 1.7 : 1) + 20 * k * Math.sign(s.lift));
    const d = `M${hx} ${hy}Q${n1((hx + x) / 2)} ${n1(cy)} ${x} ${y}`;
    lines += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${n1(4 * Math.sqrt(k))}"/><path class="dot" d="${d}" pathLength="100" fill="none" stroke="#fff" stroke-width="${n1(9 * Math.sqrt(k))}" stroke-linecap="round" stroke-dasharray="0.1 49.9" style="animation-delay:-${n1(i * 0.7)}s"/>`;
    const w = s.name.length * f * 0.62 + f * 1.3;
    const lx = Math.max(6, x - w - r + 1), ly = s.above ? y - h - r - 3 : y + r + 3;
    marks += `<circle cx="${x}" cy="${y}" r="${n1(r)}" fill="${s.color}" stroke="#fff" stroke-width="${n1(r / 3)}"/><rect x="${n1(lx)}" y="${n1(ly)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(h / 2)}" fill="${s.color}"/>${text(n1(lx + w / 2), n1(ly + h * 0.69), f, s.name, 'fill="#fff" font-weight="700" text-anchor="middle"')}`;
  });
  const hw = HOME.name.length * f * 0.62 + f * 1.5;
  return `<path d="${land.map(([x, y]) => `M${n1(x * k)} ${n1(y * k + top)}h0`).join('')}" stroke="#e39a00" stroke-width="${n1(5.6 * k)}" stroke-linecap="round"/>${lines}${marks}`
    + `<circle class="ring" cx="${hx}" cy="${hy}" r="${n1(r * 2)}" fill="${INK}" opacity=".25"/><circle cx="${hx}" cy="${hy}" r="${n1(r * 1.2)}" fill="${INK}" stroke="#fff" stroke-width="${n1(r / 3)}"/>`
    + `<rect x="${n1(hx + r * 2)}" y="${n1(hy - h / 2)}" width="${n1(hw)}" height="${n1(h)}" rx="${n1(h / 2)}" fill="${INK}"/>${text(n1(hx + r * 2 + hw / 2), n1(hy + f * 0.35), f, HOME.name, 'fill="#fff" font-weight="700" text-anchor="middle"')}`;
}

// The contributions number is left out while it is below minContributions.
function statList(s) {
  const list = [];
  if (s.contributions >= cfg.minContributions) list.push([s.contributions.toLocaleString('en-US'), 'contributions in a year', '#ff5cb0']);
  list.push([s.repos, 'public repos', '#4da3ff'], [s.live, 'live sites', '#3be8a0']);
  if (s.language) list.push([s.language.share + '%', s.language.name, YELLOW]);
  return list;
}
const heroLabel = (s) => `My code travels. ${cfg.name}, full stack and AI engineer. Built in India, shipped to teams in London, Dubai, Toronto and the USA. ${statList(s).map(([n, l]) => `${n} ${l}`).join(', ')}.`;

function heroWide(s) {
  const W = 860, H = 660, stats = statList(s);
  const xs = stats.length === 4 ? [36, 300, 480, 630] : [36, 300, 560];
  return svg(W, H, heroLabel(s), `<clipPath id="r"><rect width="${W}" height="${H}" rx="18"/></clipPath><g clip-path="url(#r)"><path fill="${YELLOW}" d="M0 0h${W}v${H}H0z"/>`
    + text(36, 84, 56, 'My code travels', `fill="${INK}" font-family="${TITLE}" letter-spacing="-1"`)
    + text(38, 122, 21, `${cfg.name}, full stack and AI engineer. Built in India,`, `fill="${INK}"`)
    + text(38, 150, 21, 'shipped to teams in four countries.', `fill="${INK}"`)
    + map(1, 196, 17) + `<path fill="${INK}" d="M0 562h${W}v98H0z"/>`
    + stats.map(([n, l, c], i) => text(xs[i], 612, 38, n, `fill="${c}" font-family="${TITLE}"`) + text(xs[i] + 1, 640, 16, l, 'fill="#fff"')).join('') + '</g>', MOTION);
}

function heroPhone(s) {
  const W = 400, H = 630, stats = statList(s);
  return svg(W, H, heroLabel(s), `<clipPath id="r"><rect width="${W}" height="${H}" rx="16"/></clipPath><g clip-path="url(#r)"><path fill="${YELLOW}" d="M0 0h${W}v${H}H0z"/>`
    + ['My code', 'travels'].map((t, i) => text(22, 68 + i * 52, 50, t, `fill="${INK}" font-family="${TITLE}" letter-spacing="-1"`)).join('')
    + [`${cfg.name}, full stack and AI`, 'engineer. Built in India, shipped to', 'teams in four countries.'].map((t, i) => text(23, 158 + i * 26, 19.5, t, `fill="${INK}"`)).join('')
    + map(W / 860, 268, 14.5) + `<path fill="${INK}" d="M0 442h${W}v188H0z"/>`
    + stats.map(([n, l, c], i) => {
      const x = i % 2 ? 230 : 22, y = 496 + (i >> 1) * 84;
      return text(x, y, 38, n, `fill="${c}" font-family="${TITLE}"`) + text(x + 1, y + 26, 16.5, l, 'fill="#fff"');
    }).join('') + '</g>', MOTION);
}

// Icons are drawn around 0,0. Use "arrow" only for projects with a link.
const ICONS = {
  arrow: '<path d="M-10 10l20-20M-5-11h16v16"/>',
  play: '<path d="M-7-12v24l20-12z" fill="currentColor"/>',
  lock: '<rect x="-12" y="-3" width="24" height="17" rx="3" fill="currentColor"/><path d="M-7-3v-5a7 7 0 0 1 14 0v5"/>',
  slides: '<rect x="-14" y="-12" width="28" height="19" rx="2.5"/><path d="M0 7v7M-7 14h14M-6 1v-3M0 1v-7M6 1v-5"/>',
};
function ticket(p, W = 416) {
  const cut = W - 110, H = 178, max = W > 416 ? 74 : 33;
  return svg(W, H, `${p.title}. ${p.text}`, `<path d="M14 4H${cut - 12}a12 12 0 0 0 24 0H${W - 14}a14 14 0 0 1 14 14V160a14 14 0 0 1-14 14H${cut + 12}a12 12 0 0 0-24 0H14a14 14 0 0 1-14-14V18A14 14 0 0 1 14 4z" fill="${p.color}"/>`
    + `<path d="M${cut} 26v128" stroke="#fff" stroke-width="3" stroke-dasharray="0.1 9" stroke-linecap="round"/>`
    + text(20, 50, 23, p.title, `fill="#fff" font-family="${TITLE}"`)
    + wrap(p.text, max).map((t, i) => text(20, 80 + i * 22, 16.5, t, 'fill="#fff"')).join('')
    + text(20, 155, 15, p.label, 'fill="#fff" font-weight="700"')
    + `<circle cx="${W - 55}" cy="89" r="28" fill="#fff"/><g transform="translate(${W - 55} 89)" color="${p.color}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${ICONS[p.icon ?? 'arrow']}</g>`);
}

// ---------- write ----------
const stats = process.argv[2] ? JSON.parse(readFileSync(process.argv[2])) : await fetchStats();
const out = new URL('../assets/', here);
mkdirSync(out, { recursive: true });
const save = (name, s) => writeFileSync(new URL(name + '.svg', out), s);
save('hero', heroWide(stats));
save('hero-phone', heroPhone(stats));
for (const p of cfg.projects) {
  save(p.file, ticket(p));
  if (p.wide) save(p.file + '-wide', ticket(p, 836));
}
console.log(stats);
