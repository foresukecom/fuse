// @ts-check
const { test, expect } = require('./fixtures');

async function openPage(context, name = 'a') {
  const page = await context.newPage();
  await page.goto(`https://example.test/${name}`);
  return page;
}

// Shadow DOM の中の要素は Playwright のロケーターがそのまま辿れる
const timerHost = (page) => page.locator('fuse-timer');
const timerText = (page) => timerHost(page).locator('.display span');

async function startTimer(popup, minutes, seconds = 0) {
  await popup.locator('#minutesInput').fill(String(minutes));
  await popup.locator('#secondsInput').fill(String(seconds));
  await popup.locator('#startTimer').click();
}

test('開始すると、開いている全タブにタイマーが表示される', async ({ context, popup }) => {
  const pageA = await openPage(context, 'a');
  const pageB = await openPage(context, 'b');

  await startTimer(popup, 1);

  await expect(timerText(pageA)).toHaveText(/^0[01]:[0-9]{2}$/);
  await expect(timerText(pageB)).toHaveText(/^0[01]:[0-9]{2}$/);
});

test('開始後に開いたタブにもタイマーが表示される', async ({ context, popup }) => {
  await startTimer(popup, 1);
  const page = await openPage(context);
  await expect(timerHost(page)).toHaveCount(1);
});

test('×ボタンで停止すると、すべてのタブから消えて再表示されない', async ({ context, popup }) => {
  const pageA = await openPage(context, 'a');
  const pageB = await openPage(context, 'b');
  await startTimer(popup, 1);
  await expect(timerHost(pageA)).toHaveCount(1);

  await timerHost(pageA).locator('.close').click();

  await expect(timerHost(pageA)).toHaveCount(0);
  await expect(timerHost(pageB)).toHaveCount(0);
  // 以前は1秒ごとの同期で再表示されていた
  await pageA.waitForTimeout(2000);
  await expect(timerHost(pageA)).toHaveCount(0);
});

test('時間になると完了メッセージが表示され、停止ボタンで消せる', async ({ context, popup }) => {
  const page = await openPage(context);
  await startTimer(popup, 0, 2);

  await expect(timerText(page)).toHaveText('💥 時間です！', { timeout: 5000 });

  await popup.reload();
  await expect(popup.locator('#status')).toHaveText('時間になりました');
  await popup.locator('#stopTimer').click();
  await expect(timerHost(page)).toHaveCount(0);
});

test('テーマを変えると、開いている全タブに反映される', async ({ context, popup }) => {
  const page = await openPage(context);
  await startTimer(popup, 0, 3);
  await expect(timerText(page)).toHaveText('💥 時間です！', { timeout: 5000 });

  await popup.locator('#themeSelect').selectOption('ship');

  await expect(timerText(page)).toHaveText('🏝️ 到着しました！');
});

test('ページのスタイルを変更しない', async ({ context, popup }) => {
  const page = await openPage(context);
  await startTimer(popup, 1);
  await expect(timerHost(page)).toHaveCount(1);

  // 拡張機能のスタイルは Shadow DOM の中だけにあり、ページのスタイルシートは増えない
  expect(await page.evaluate(() => document.styleSheets.length)).toBe(1);
  // ページ側の @keyframes pulse が上書きされていない
  const pulse = await page.evaluate(() => {
    const rule = [...document.styleSheets[0].cssRules].find((r) => r instanceof CSSKeyframesRule && r.name === 'pulse');
    return rule && rule.cssText;
  });
  expect(pulse).toContain('opacity');
});

test('ページのコンソールにログを出さない', async ({ context, popup }) => {
  const page = await context.newPage();
  const logs = [];
  page.on('console', (msg) => logs.push(msg.text()));
  await page.goto('https://example.test/');
  await startTimer(popup, 0, 2);
  await expect(timerText(page)).toHaveText('💥 時間です！', { timeout: 5000 });
  expect(logs).toEqual([]);
});

test('完了メッセージが目的地アイコンや導火線と重ならない', async ({ context, popup }) => {
  const page = await openPage(context);
  await popup.locator('#themeSelect').selectOption('ship');
  await startTimer(popup, 0, 2);
  await expect(timerText(page)).toHaveText('🏝️ 到着しました！', { timeout: 5000 });
  // 完了アニメーション（1秒）が終わるのを待つ
  await page.waitForTimeout(1200);

  const box = (selector) => timerHost(page).locator(selector).boundingBox();
  const [target, display, line] = await Promise.all([box('.target-icon'), box('.display'), box('.fuse-line')]);
  expect(target.x + target.width).toBeLessThanOrEqual(display.x);
  expect(line.x + line.width).toBeLessThanOrEqual(target.x);
});

test('スライドを全画面表示にしても、タイマーが手前に表示される', async ({ context, popup }) => {
  const page = await openPage(context);
  await startTimer(popup, 1);
  await page.bringToFront();
  await expect(timerHost(page)).toHaveCount(1);

  // タイマー表示の中央にある要素が、タイマー自身かどうか
  const timerIsOnTop = () => page.evaluate(() => {
    const host = document.querySelector('fuse-timer');
    const rect = host.shadowRoot.querySelector('.display').getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === host;
  });

  await page.locator('#fullscreen').click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect.poll(timerIsOnTop).toBe(true);

  // 全画面を終えたら元の場所に戻り、引き続き表示される
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => page.evaluate(() => document.querySelector('fuse-timer').parentElement === document.body)).toBe(true);
  await expect.poll(timerIsOnTop).toBe(true);
});

test('ワンクリックのボタンで、その時間のタイマーをすぐに開始する', async ({ context, popup }) => {
  const page = await openPage(context);
  await popup.getByRole('button', { name: '10分', exact: true }).click();

  await expect(timerText(page)).toHaveText(/^(10:00|09:5[0-9])$/);
  await expect(popup.locator('#status')).toHaveText('タイマー開始: 10分');
  await expect(popup.locator('#minutesInput')).toHaveValue('10');
  // 実行中は開始もワンクリックのボタンも押せない
  await expect(popup.getByRole('button', { name: '5分', exact: true })).toBeDisabled();
  await expect(popup.locator('#startTimer')).toBeDisabled();
});

test('分と秒を組み合わせた時間で開始できる', async ({ context, popup }) => {
  const page = await openPage(context);
  await startTimer(popup, 1, 30);

  await expect(timerText(page)).toHaveText(/^01:(30|29|28)$/);
  await expect(popup.locator('#status')).toHaveText('タイマー開始: 1分30秒');
});

test('0分0秒や負の値では開始しない', async ({ context, popup }) => {
  const page = await openPage(context);
  for (const [minutes, seconds] of [[0, 0], [-1, 0]]) {
    await startTimer(popup, minutes, seconds);
    await expect(popup.locator('#status')).toHaveText('時間を正しく設定してください');
  }
  await expect(timerHost(page)).toHaveCount(0);
});
