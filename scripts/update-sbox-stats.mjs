import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = 'https://sbox.game/limestudio';

export async function writeStats(directory, { players, hours }) {
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(players) ||
      !/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[KMB]?$/i.test(hours)) {
    throw new Error('Unexpected s&box counter format; keeping the previous stats.');
  }

  const text = `${players} players · ${hours} hours played`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="22" viewBox="0 0 280 22" role="img" aria-labelledby="title desc">
  <title id="title">${text}</title>
  <desc id="desc">Lime Studio on s&amp;box. Players across released games and total hours played, as displayed at ${source}.</desc>
  <style>text{fill:#1f2328}@media(prefers-color-scheme:dark){text{fill:#e6edf3}}</style>
  <text x="0" y="16" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="16">${text}</text>
</svg>
`;
  const parsedHours = /^(.*?)([KMB])?$/i.exec(hours.replaceAll(',', ''));
  const totalHours = Number(parsedHours[1]) * ({ K: 1000, M: 1e6, B: 1e9 }[parsedHours[2]?.toUpperCase()] ?? 1);
  const stats = {
    source,
    players: Number(players.replaceAll(',', '')),
    hoursPlayed: totalHours,
    hoursPlayedDisplay: hours,
    hoursPlayedRounded: Boolean(parsedHours[2]),
  };
  if (!Number.isSafeInteger(stats.players) || !Number.isFinite(totalHours)) {
    throw new Error('Counters are outside the supported numeric range.');
  }
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'limestudio.svg'), svg);
  await writeFile(join(directory, 'limestudio.json'), JSON.stringify(stats, null, 2) + '\n');
}

async function readStats() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ locale: 'en-US' });
    const response = await page.goto(source, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw new Error('Could not load the official s&box organization page.');
    const readCounter = (name, description) => page.locator('.tile')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .filter({ has: page.getByText(description, { exact: true }) })
      .locator('.counter').innerText({ timeout: 30000 });
    const [players, hours] = await Promise.all([
      readCounter('Players', 'Across released games'),
      readCounter('Hours', 'Total play time'),
    ]);
    return { players: players.trim(), hours: hours.trim() };
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Usage: node scripts/update-sbox-stats.mjs <output-directory>');
  await writeStats(process.argv[2], await readStats());
}
