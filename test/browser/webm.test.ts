// WebM export (kit/file/webm.ts). The Animator's sample and the Deck's film are encoded by the browser's VideoEncoder
// and written by our own muxer. They must play in a <video> at the right width and length, with frames close to the
// drawn ones. A browser with no encoder has no WebM row.
import { test, expect, afterEach, vi } from 'vitest';
import { appOf } from '../../src/kit/core/apps.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { pageSvg } from '../../src/kit/draw/draw.ts';
import { canvas } from '../../src/kit/draw/raster.ts';
import { webmOf, type WebmFrame } from '../../src/kit/file/webm.ts';
import { parse } from '../../src/doc/index.ts';
import { animFrames } from '../../src/apps/anim/view.ts';
import { animWebm } from '../../src/apps/anim/def.ts';
import { deckFrames } from '../../src/apps/deck/view.ts';
import { H, W } from '../../src/apps/draw/model.ts';
import { mount, openDrawerDoc, until } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', location.pathname);
});

/** Loads the file in a <video> and waits for its metadata. */
async function play(bytes: Uint8Array): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  const loaded = new Promise((done, failed) => {
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('error', () => failed(new Error(`does not play: ${video.error?.message}`)), { once: true });
  });
  video.src = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'video/webm' }));
  document.body.append(video);
  await loaded;
  return video;
}

/** The frame that the player shows at `s` seconds, as RGBA. */
async function frameAt(video: HTMLVideoElement, s: number): Promise<Uint8ClampedArray> {
  const seeked = new Promise((done) => video.addEventListener('seeked', done, { once: true }));
  video.currentTime = s;
  await seeked;
  const c = document.createElement('canvas');
  [c.width, c.height] = [video.videoWidth, video.videoHeight];
  const g = c.getContext('2d')!;
  g.drawImage(video, 0, 0);
  return g.getImageData(0, 0, c.width, c.height).data;
}

/** The mean difference between two pictures per channel, from 0 to 255. */
const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
  return sum / ((a.length / 4) * 3);
};

const sample = async (id: string) => (await appOf(id)!.templates())[0].doc;

test("the Animator's sample plays as WebM at its size and length", async () => {
  const doc = await sample('anim');
  const { pages, delayMs } = animFrames(parse(doc));
  const bytes = (await animWebm(doc))!;
  expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  const video = await play(bytes);
  expect([video.videoWidth, video.videoHeight]).toEqual([W, H]);
  expect(Math.abs(video.duration * 1000 - pages.length * delayMs)).toBeLessThanOrEqual(delayMs);
  video.remove();
}, 60_000);

test("the Deck's film plays as WebM, 960 wide, at its length", async () => {
  const deck = appOf('deck')!;
  const doc = await sample('deck');
  const pages = deckFrames(doc);
  const bytes = (await deck.exports!.find((f) => f.ext === 'webm')!.build(doc, { def: deck, title: '', link: location.href })) as Uint8Array;
  const video = await play(bytes);
  expect(video.videoWidth).toBe(960);
  expect(video.videoHeight).toBe(2 * Math.round((960 * pages[0].h) / pages[0].w / 2));
  // The film's length is the sum of the times its frames are held (deckFrames), three seconds or more each.
  const held = pages.reduce((n, p) => n + p.ms, 0);
  expect(pages.every((p) => p.ms >= 3000)).toBe(true);
  expect(Math.abs(video.duration * 1000 - held)).toBeLessThanOrEqual(1500);
  // The player can seek to the last frame.
  expect((await frameAt(video, video.duration - 0.7)).length).toBe(video.videoWidth * video.videoHeight * 4);
  video.remove();
}, 120_000);

test('the default bitrate, six Mbit/s, is at least as close to the drawing as one', async () => {
  const doc = await sample('anim');
  const { pages, delayMs } = animFrames(parse(doc));
  const drawn: HTMLCanvasElement[] = [];
  for (const p of pages) drawn.push((await canvas(pageSvg(p), W, H))!);
  async function* frames(): AsyncIterable<WebmFrame> {
    for (const c of drawn) yield { canvas: c, ms: delayMs };
  }
  const at = Math.floor(pages.length / 2);
  const want = drawn[at].getContext('2d')!.getImageData(0, 0, W, H).data;
  const tried: Record<number, { bytes: number; off: number }> = {};
  for (const rate of [1_000_000, 6_000_000]) {
    const bytes = (await webmOf(frames(), W, H, rate))!;
    const video = await play(bytes);
    tried[rate] = { bytes: bytes.length, off: diff(await frameAt(video, (at * delayMs + delayMs / 2) / 1000), want) };
    video.remove();
  }
  console.log('webm bitrates', JSON.stringify(tried));
  // The default rate is BITRATE in kit/file/webm.ts. Its frame is very close to the drawing, and no further from it
  // than the lower rate's.
  expect((await animWebm(doc))!.length).toBe(tried[6_000_000].bytes);
  expect(tried[6_000_000].off).toBeLessThan(3);
  expect(tried[6_000_000].off).toBeLessThanOrEqual(tried[1_000_000].off + 0.5);
}, 120_000);

test('with no video encoder the Download table has GIF but no WebM', async () => {
  vi.stubGlobal('VideoEncoder', undefined);
  const shell = await mount(`#/v1/anim/${encodeDoc(await sample('anim'))}`);
  await until(() => !!shell.querySelector('to-anim-editor'), 10_000);
  await openDrawerDoc(shell);
  shell.querySelector<HTMLButtonElement>('.to-drawer-download > button')!.click();
  const labels = () => [...shell.querySelectorAll<HTMLElement>('.to-drawer-download .to-menu-row')].map((r) => r.getAttribute('aria-label'));
  await until(() => labels().includes('Animated GIF'));
  // The browser was asked again and said no, so there is still no row.
  await new Promise((r) => setTimeout(r, 200));
  await shell.updateComplete;
  expect(labels()).toContain('Animated GIF');
  expect(labels().some((l) => /WebM/.test(l ?? ''))).toBe(false);
}, 30_000);
