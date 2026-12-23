// node md/test/asks.js [截圖資料夾]：別人從分享連結提出修改 → 作者看過再合併
const {chromium, devices} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const shots = process.argv[2]; let fails = 0; const ok = (n, v) => { if (!v) fails++; console.log(v ? 'PASS' : 'FAIL', n); };
const sso = require('http').createServer((q, r) => { const u = /on4g_sso=(\w+)/.exec(q.headers.cookie || '')?.[1]; r.end(JSON.stringify({authenticated: !!u, username: u})); }).listen(8089);
(async () => {
  const b = await chromium.launch();
  const run = async (n, port, o) => {
    const T = fs.mkdtempSync(os.tmpdir() + '/mda-'), U = `http://localhost:${port}/`, phone = n === 'phone', pages = [];
    const srv = spawn('python3', [path.join(__dirname, '../serve.py')], {env: {...process.env, MD_BIND: '127.0.0.1', MD_PORT: port, MD_DB: T + '/t.sqlite', MD_ORIGIN: U.slice(0, -1), SSO_ME_URL: 'http://127.0.0.1:8089/'}});
    try {
      await new Promise(r => setTimeout(r, 1200));
      const P = (m, v) => ok(n + ' ' + m, v), user = async (name, inside) => {
        const c = await b.newContext(o); c.setDefaultTimeout(9000); if (inside) await c.addCookies([{name: 'on4g_sso', value: name, url: U}]); if (!shots) await c.route(/googleapis|gstatic/, r => r.abort());
        await c.route(/sso\.onlte\.com/, async r => { await c.addCookies([{name: 'on4g_sso', value: name, url: U}]); r.fulfill({status: 302, headers: {location: new URL(r.request().url()).searchParams.get('redirect')}}); });
        const p = await c.newPage(); pages.push(p); p.on('pageerror', e => P(name + ' pageerror ' + e.message, false)); p.on('console', m => /Content Security/.test(m.text()) && P(m.text(), false)); p.on('dialog', d => d.accept()); return p; };
      const shot = (s, q) => shots && q.waitForTimeout(250).then(() => q.screenshot({path: `${shots}/${n}-${s}.png`})), wide = q => q.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const type = async (q, text, s) => { await q.click(`article p:has-text("${text}")`); await q.keyboard.press('End'); await q.keyboard.type(s); }, art = q => q.textContent('article');
      const a = await user('amy', true); await a.goto(U); await a.waitForFunction(() => document.querySelector('#who').textContent);
      await a.fill('#text', '# 社團公告\n\n集合時間是六點。\n\n地點在圖書館。\n\n記得帶學生證。\n'); await a.click('#ok'); await a.click('#share'); await a.click('#son'); await a.waitForSelector('#surl:visible'); const link = await a.inputValue('#slink');
      const c = await user('bob'); await c.goto(link); await c.waitForSelector('article h1'); P('沒開放就沒有提出修改', !await c.isVisible('#edit'));
      await a.check('#sedit'); await shot('share', a); await a.waitForTimeout(300); P('打開後連結和期限不變', await a.inputValue('#slink') === link && /到期/.test(await a.textContent('#sinfo'))); await a.click('#sharebox .x');
      await c.reload(); await c.waitForSelector('#edit:visible'); P('按鈕寫提出修改', await c.textContent('#edit') === '提出修改'); await shot('view', c);
      await c.click('#edit'); await c.waitForSelector('.visual article'); P('登入後直接回來改', c.url() === link && await c.isVisible('#sendask') && !await c.isVisible('#save') && !await c.isVisible('#name') && !await c.isVisible('#share') && !await c.isVisible('#cloudbox'));
      await type(c, '集合時間', '半。'); await c.waitForTimeout(700); await c.reload(); await c.waitForSelector('.visual article'); P('重新整理草稿還在', (await art(c)).includes('半。')); await type(c, '記得帶', '還有雨傘'); await c.waitForTimeout(600); await shot('propose', c); P('提議畫面不溢出', await wide(c));
      await c.click('#sendask'); await c.fill('#snotein', '時間改了，會下雨'); await shot('send', c); await c.click('#sgo'); await c.waitForSelector('#note:visible'); P('送出後看到的還是原文', (await c.textContent('#note')).includes('等作者看過') && !(await art(c)).includes('雨傘')); await shot('sent', c);
      await c.click('#edit'); P('可以接著改', (await art(c)).includes('雨傘')); await type(c, '記得帶', '喔'); await c.click('#sendask'); P('說明還在', await c.inputValue('#snotein') === '時間改了，會下雨'); await c.click('#sgo'); await c.waitForSelector('#note:visible');
      // 作者
      await a.reload(); await a.waitForSelector('#note:visible'); P('作者看到有建議', (await a.textContent('#note')).includes('1 個') && (await a.textContent('#cloud')).includes('1 個修改建議')); await shot('notice', a);
      await a.click('#edit'); await type(a, '地點在', '一樓'); await a.click('#save'); await a.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); await a.click('#done');
      await a.click('#note button'); await a.waitForSelector('#adoc .new'); P('看得到改哪裡', (await a.locator('#adoc .new .spot').allTextContents()).join() === '半。,還有雨傘喔' && (await a.textContent('#ainfo')).includes('會下雨')); await shot('review', a); P('審核畫面不溢出', await wide(a));
      await a.fill('#areply', '感謝'); await a.click('#ayes'); await a.waitForSelector('#asks', {state: 'hidden'}); let t = await art(a); P('合併：兩邊的修改都在', t.includes('六點。半。') && t.includes('圖書館。一樓') && t.includes('雨傘喔') && !await a.isVisible('#note')); await shot('merged', a);
      if (phone) await a.click('#more'); await a.click('#log'); await a.waitForSelector('#hist[open]'); P('版本紀錄寫誰提的', (await a.textContent('#hlist button')).startsWith('合併 bob 的建議')); await a.click('#hist .x');
      await c.reload(); await c.waitForSelector('#note:visible'); P('提的人看到結果', (await c.textContent('#note')).includes('已經合併了。作者說：「感謝」') && (await art(c)).includes('雨傘喔'));
      // 撞到同一段
      await c.click('#edit'); await type(c, '地點在', '門口'); await c.click('#sendask'); await c.click('#sgo'); await c.waitForSelector('#note:visible'); await a.click('#edit'); await type(a, '地點在', '大廳'); await a.click('#save'); await a.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); await a.click('#done'); await a.reload(); await a.click('#note button');
      await a.waitForSelector('#ainfo .warn'); await a.click('#ayes'); await a.waitForSelector('#clash[open]'); P('撞到同一段會問', (await a.textContent('#clash')).includes('用對方的')); await shot('clash', a); await a.click('#clash [data-p=theirs]'); await a.waitForSelector('#asks', {state: 'hidden'}); t = await art(a); P('用對方的', t.includes('一樓門口') && !t.includes('大廳'));
      // 不採用、撤回、放棄
      await c.reload(); await c.waitForSelector('article h1'); await c.click('#edit'); await type(c, '記得帶', '亂改'); await c.click('#sendask'); await c.click('#sgo'); await c.waitForSelector('#note:visible'); await a.reload(); await a.click('#note button'); await a.waitForSelector('#ano:enabled'); await a.fill('#areply', '先不用'); await a.click('#ano'); await a.waitForSelector('#asks', {state: 'hidden'}); P('不採用不會改到文件', !(await art(a)).includes('亂改'));
      await c.reload(); await c.waitForSelector('#note:visible'); P('提的人知道沒採用', (await c.textContent('#note')).includes('沒有被採用。作者說：「先不用」')); await shot('refused', c); await c.click('#note button:has-text("接著改")'); await c.waitForSelector('.visual article'); P('可以從沒採用的那份接著改', (await art(c)).includes('亂改')); await type(c, '記得帶', '再試'); await c.click('#quit'); P('不改了就回原文', !(await art(c)).includes('再試') && !(await art(c)).includes('亂改')); await c.click('#edit'); await type(c, '記得帶', '三'); await c.click('#sendask'); await c.click('#sgo'); await c.waitForSelector('#note button'); await c.click('#note button'); await c.waitForSelector('#note', {state: 'hidden'}); P('可以撤回', await c.textContent('#edit') === '提出修改');
      // 通知信的連結
      await c.click('#edit'); await type(c, '記得帶', '四'); await c.click('#sendask'); await c.click('#sgo'); await c.waitForSelector('#note:visible'); const id = await a.evaluate(async () => (await (await fetch('/api/docs')).json())[0].id);
      const m = await user('amy'); await m.goto(U + '?doc=' + id); await m.waitForSelector('#adoc .new'); P('從信點進來：登入後直接看到修改', m.url() === U && (await art(m)).includes('社團公告'));
      // 分支圖：合併的接回主線、等著的紅色虛線、沒採用的灰色
      await a.reload(); await a.waitForSelector('#note:visible'); if (phone) await a.click('#more'); await a.click('#log'); await a.waitForSelector('.graph'); const g = await a.evaluate(() => ({m: document.querySelectorAll('.graph .l.merged').length, o: document.querySelectorAll('.graph .l.open').length, c: document.querySelectorAll('.graph .l.closed').length, dots: document.querySelectorAll('.graph .d').length, rows: document.querySelectorAll('#hlist button').length, bad: [...document.querySelectorAll('.graph path')].some(p => /NaN|undefined/.test(p.getAttribute('d')))}));
      P('分支圖 ' + JSON.stringify(g), g.m === 2 && g.o === 1 && g.c === 1 && g.dots === g.rows && !g.bad && await wide(a)); await shot('tree', a); await a.click('#hlist .ask.merged >> nth=0'); await a.waitForSelector('#hdoc .new'); if (phone) await a.click('#hback'); await a.waitForSelector('.graph', {state: 'attached'}); P('返回後圖還在', await a.locator('.graph').count() === 1 && await a.locator('.graph .d').count() === g.rows); await a.click('#hlist .ask.open'); await a.waitForSelector('#adoc .new'); P('點等著的直接去看建議', true); await a.click('#asks .x');
      if (phone) await a.click('#more'); await a.click('#log'); await a.click('#hlist .ask.closed'); await a.waitForSelector('#adoc .new'); P('沒採用的還看得到改了什麼', (await a.locator('#adoc .new .spot').allTextContents()).join() === '亂改' && (await a.textContent('#ainfo')).includes('沒有採用') && await a.inputValue('#areply') === '先不用' && !await a.isVisible('#ano') && await wide(a)); await shot('closed', a);
      await a.click('#ayes'); await a.waitForFunction(() => /亂改/.test(document.querySelector('article').textContent)); P('之後可以改成合併', true); if (await a.isVisible('#asks')) { if (phone && await a.isVisible('#aback')) await a.click('#aback'); await a.click('#alist button:has-text("已合併") >> nth=0'); await a.waitForSelector('#hdoc .new'); P('已合併的直接跳到那一版', true); await a.click('#hist .x'); }
      const own = pages[0]; await own.goto(link); await own.waitForSelector('article h1'); P('作者自己開連結不會看到提出修改', !await own.isVisible('#edit'));
    } catch (e) { ok(n + ' ' + e.stack.slice(0, 600), false); if (shots) for (const [i, y] of pages.entries()) await y.screenshot({path: `${shots}/${n}-FAIL${i}.png`}).catch(() => {}); } finally { srv.kill(); fs.rmSync(T, {recursive: true}); }
  };
  await Promise.all([run('phone', '8087', devices['iPhone 13']), run('pc', '8088', {viewport: {width: 1280, height: 800}})]);
  await b.close(); sso.close(); console.log(fails ? fails + ' 項失敗' : '全部通過'); process.exit(fails ? 1 : 0);
})();
