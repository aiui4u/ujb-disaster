import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const destination = resolve(process.argv[2] ?? 'pages-output');
const { at, feeds, warnings, weather, generatedAt } = JSON.parse(await readFile('web/data.json', 'utf8'));
if (!Array.isArray(feeds) || !generatedAt || !Number.isFinite(Date.parse(generatedAt))) {
  throw new Error('게시할 수집 자료의 형식이 올바르지 않습니다.');
}

const detailIds = new Set(['rain', 'pop', 'rain6']);
const details = feeds.filter(feed => detailIds.has(feed.id));
const summaryFeeds = feeds.map(feed => detailIds.has(feed.id) ? { ...feed, rows: [] } : feed);
const publicWarnings = warnings && { ...warnings, error: warnings.error ? '특보 갱신 지연' : null };
const publicWeather = weather && { ...weather, warnings: publicWarnings };
const files = {
  'data.json': { at, feeds: summaryFeeds, warnings: publicWarnings, weather: publicWeather, generatedAt },
  'feed-details.json': { generatedAt, feeds: details }
};

await mkdir(destination, { recursive: true });
await cp('web/index.html', resolve(destination, 'index.html'));
await cp('web/assets', resolve(destination, 'assets'), { recursive: true });
for (const [name, data] of Object.entries(files)) {
  await writeFile(resolve(destination, name), JSON.stringify(data) + '\n');
}
