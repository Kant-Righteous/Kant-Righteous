import { writeFile, readFile } from 'node:fs/promises';

const USER = process.env.GH_USER || 'Kant-Righteous';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const C = { bg: '#0A0706', line: '#2A1F19', tx: '#F5EEE8', mu: '#A39488', amber: '#FFB547', orange: '#FF7A45', purple: '#8B7BFF', mint: '#6FF3C9', blue: '#5EC8FF', pink: '#FF5FA2' };
const PALETTE = [C.amber, C.orange, C.purple, C.mint, C.blue, C.pink, '#C2B5AA'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const headers = { 'User-Agent': 'profile-cards', Accept: 'application/vnd.github+json', ...(TOKEN && { Authorization: `Bearer ${TOKEN}` }) };

async function gh(path) {
  const r = await fetch(`https://api.github.com${path}`, { headers });
  if (!r.ok) throw new Error(`${path} → ${r.status}`);
  return r.json();
}

async function calendar() {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query, variables: { login: USER } }) });
  if (!r.ok) throw new Error(`graphql → ${r.status}`);
  const j = await r.json();
  return j.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }));
}

export async function collect() {
  const [repos, days] = await Promise.all([gh(`/users/${USER}/repos?per_page=100&type=owner`), calendar()]);
  const counts = {};
  for (const r of repos) if (!r.fork && r.language) counts[r.language] = (counts[r.language] || 0) + 1;
  const sum = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({ name: name === 'Jupyter Notebook' ? 'Jupyter' : name, pct: Math.round((n / sum) * 100) }));
  return { days, languages };
}

export function summarize(days) {
  let total = 0, active = 0, best = { count: 0, date: '' }, streak = 0, run = 0;
  const months = {};
  for (const d of days) {
    total += d.count;
    if (d.count) { active++; run++; streak = Math.max(streak, run); } else run = 0;
    if (d.count > best.count) best = d;
    const m = d.date.slice(0, 7);
    months[m] = (months[m] || 0) + d.count;
  }
  const [peakKey, peak] = Object.entries(months).sort((a, b) => b[1] - a[1])[0] || ['', 0];
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push({ date: days[i].date, count: days.slice(i, i + 7).reduce((a, d) => a + d.count, 0) });
  return { total, active, best, streak, peak, peakMonth: peakKey, weeks };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (n) => n.toLocaleString('en-US');
const sans = `font-family="'Segoe UI',Inter,-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif"`;
const mono = `font-family="'JetBrains Mono','SF Mono',Consolas,'DejaVu Sans Mono',Menlo,monospace"`;
const monthName = (key) => (key ? `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}` : '');

function frame(W, H, title, body, label, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<defs><linearGradient id="e" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.amber}" stop-opacity=".6"/><stop offset=".5" stop-color="${C.orange}" stop-opacity=".2"/><stop offset="1" stop-color="${C.purple}" stop-opacity=".6"/></linearGradient>
<radialGradient id="g1" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(0 0) scale(${W * 0.45} ${H})"><stop offset="0" stop-color="${C.orange}" stop-opacity=".16"/><stop offset="1" stop-color="${C.orange}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(${W} ${H}) scale(${W * 0.45} ${H})"><stop offset="0" stop-color="${C.purple}" stop-opacity=".2"/><stop offset="1" stop-color="${C.purple}" stop-opacity="0"/></radialGradient>
<clipPath id="card"><rect width="${W}" height="${H}" rx="18"/></clipPath>${defs}</defs>
<g clip-path="url(#card)"><rect width="${W}" height="${H}" fill="${C.bg}"/>
<path d="${Array.from({ length: Math.ceil(W / 40) + 1 }, (_, i) => `M${i * 40} 0V${H}`).join('')}${Array.from({ length: Math.ceil(H / 40) + 1 }, (_, i) => `M0 ${i * 40}H${W}`).join('')}" stroke="${C.amber}" stroke-opacity=".04"/>
<rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>
<text x="36" y="46" ${mono} font-size="13" letter-spacing="3.5" fill="${C.amber}">${esc(title)}</text>
${body}</g>
<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="17.25" fill="none" stroke="url(#e)" stroke-width="1.5"/>
</svg>\n`;
}

export function activityCard(s) {
  const W = 1000, H = 300;
  const tiles = [
    [fmt(s.active), 'active days', C.orange],
    [fmt(s.best.count), 'on the busiest day', C.purple],
    [fmt(s.peak), `best month · ${monthName(s.peakMonth)}`, C.mint],
  ];
  const tileSvg = tiles.map(([v, k, col], i) => {
    const x = 420 + i * 190;
    return `<g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="${0.3 + i * 0.25}s" dur=".6s" fill="freeze"/>
<rect x="${x}" y="76" width="3" height="58" rx="1.5" fill="${col}"/>
<text x="${x + 16}" y="112" ${sans} font-size="34" font-weight="700" fill="${C.tx}">${esc(v)}</text>
<text x="${x + 16}" y="132" ${sans} font-size="12.5" fill="${C.mu}">${esc(k)}</text></g>`;
  }).join('\n');

  const cx0 = 36, cx1 = W - 36, cy0 = 172, cy1 = 258;
  const n = s.weeks.length, max = Math.max(...s.weeks.map((w) => w.count), 1);
  const pts = s.weeks.map((w, i) => [cx0 + (i / (n - 1)) * (cx1 - cx0), cy1 - (Math.sqrt(w.count / max)) * (cy1 - cy0)]);
  let line = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2;
    line += ` C${mx.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  const area = `${line} L${cx1} ${cy1} L${cx0} ${cy1} Z`;
  const labels = [];
  let last = '';
  s.weeks.forEach((w, i) => {
    const m = w.date.slice(5, 7);
    if (m !== last && i > 0 && i < n - 2) labels.push(`<text x="${pts[i][0].toFixed(1)}" y="${cy1 + 22}" ${mono} font-size="11" fill="${C.mu}" text-anchor="middle">${MONTHS[+m - 1]}</text>`);
    last = m;
  });
  const defs = `<linearGradient id="num" x1="0" x2="1"><stop offset="0" stop-color="${C.amber}"/><stop offset=".55" stop-color="${C.orange}"/><stop offset="1" stop-color="${C.purple}"/></linearGradient>
<linearGradient id="stroke" x1="0" x2="1"><stop offset="0" stop-color="${C.amber}"/><stop offset=".5" stop-color="${C.orange}"/><stop offset="1" stop-color="${C.purple}"/></linearGradient>
<linearGradient id="fillA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.orange}" stop-opacity=".35"/><stop offset="1" stop-color="${C.purple}" stop-opacity="0"/></linearGradient>
<linearGradient id="shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="numclip"><text x="34" y="128" ${sans} font-size="72" font-weight="800" letter-spacing="-2">${esc(fmt(s.total))}</text></clipPath>
<clipPath id="reveal"><rect x="0" y="0" width="0" height="${H}"><animate attributeName="width" from="0" to="${W}" dur="2.2s" begin=".2s" fill="freeze"/></rect></clipPath>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>`;
  const body = `<text x="34" y="128" ${sans} font-size="72" font-weight="800" letter-spacing="-2" fill="url(#num)">${esc(fmt(s.total))}</text>
<g clip-path="url(#numclip)"><rect x="-120" y="60" width="90" height="80" fill="url(#shine)" transform="skewX(-20)"><animate attributeName="x" values="-120;420;420" keyTimes="0;.35;1" dur="5s" repeatCount="indefinite"/></rect></g>
<text x="36" y="152" ${sans} font-size="14" fill="${C.mu}">contributions in the last year</text>
${tileSvg}
<path d="M${cx0} ${cy1}H${cx1}" stroke="${C.line}"/>
<g clip-path="url(#reveal)"><path d="${area}" fill="url(#fillA)"/>
<path d="${line}" fill="none" stroke="url(#stroke)" stroke-width="5" opacity=".45" filter="url(#glow)"/>
<path id="trend" d="${line}" fill="none" stroke="url(#stroke)" stroke-width="2.2" stroke-linecap="round"/></g>
<g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="2.4s" dur=".4s" fill="freeze"/>
<circle r="9" fill="${C.amber}" opacity=".25"><animateMotion dur="9s" begin="2.4s" repeatCount="indefinite"><mpath href="#trend"/></animateMotion></circle>
<circle r="4" fill="#FFF6E8"><animateMotion dur="9s" begin="2.4s" repeatCount="indefinite"><mpath href="#trend"/></animateMotion></circle></g>
${labels.join('\n')}`;
  return frame(W, H, 'ACTIVITY · LAST 12 MONTHS', body, `${s.total} contributions in the last year`, defs);
}

export function languagesCard(languages) {
  const W = 1000, H = 150;
  const langs = languages.slice(0, 7);
  const total = langs.reduce((a, l) => a + l.pct, 0) || 1;
  const bw = W - 72;
  let x = 36;
  const bar = langs.map((l, i) => {
    const w = Math.max((l.pct / total) * bw - 3, 2);
    const s = `<rect x="${x.toFixed(1)}" y="66" width="0" height="12" rx="4" fill="${PALETTE[i]}"><animate attributeName="width" from="0" to="${w.toFixed(1)}" begin="${0.2 + i * 0.15}s" dur=".7s" fill="freeze" calcMode="spline" keySplines=".2 .8 .2 1" keyTimes="0;1"/></rect>`;
    x += (l.pct / total) * bw; return s;
  }).join('\n');
  const step = bw / langs.length;
  const legend = langs.map((l, i) => {
    const lx = 36 + i * step;
    return `<circle cx="${(lx + 5).toFixed(1)}" cy="111" r="5" fill="${PALETTE[i]}"/>
<text x="${(lx + 17).toFixed(1)}" y="116" ${sans} font-size="14" fill="${C.tx}">${esc(l.name)}</text>
<text x="${(lx + 17).toFixed(1)}" y="134" ${mono} font-size="11.5" fill="${C.mu}">${l.pct}%</text>`;
  }).join('\n');
  return frame(W, H, 'LANGUAGES · BY REPOSITORY', `<rect x="36" y="66" width="${bw}" height="12" rx="4" fill="${C.line}"/>\n${bar}\n${legend}`, `Most used languages of ${USER}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const d = process.env.CARDS_DATA ? JSON.parse(await readFile(process.env.CARDS_DATA, 'utf8')) : await collect();
  await writeFile('assets/activity.svg', activityCard(summarize(d.days)));
  await writeFile('assets/languages.svg', languagesCard(d.languages));
  console.log('cards written');
}
