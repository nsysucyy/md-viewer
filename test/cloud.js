// node md/test/cloud.js [截圖資料夾]：自動儲存、版本紀錄、合併、分享、最近刪除
const {chromium, devices} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const shots = process.argv[2]; let fails = 0; const ok = (n, v) => { if (!v) fails++; console.log(v ? 'PASS' : 'FAIL', n); };
const sso = require('http').createServer((q, r) => { const u = /on4g_sso=(\w+)/.exec(q.headers.cookie || '')?.[1]; r.end(JSON.stringify({authenticated: !!u, username: u})); }).listen(8094);
(async () => {
  const b = await chromium.launch();
  const run = async (n, port, o) => {
    const T = fs.mkdtempSync(os.tmpdir() + '/mdc-'), U = `http://localhost:${port}/`;
    const srv = spawn('python3', [path.join(__dirname, '../serve.py')], {env: {...process.env, MD_BIND: '127.0.0.1', MD_PORT: port, MD_DB: T + '/t.sqlite', MD_ORIGIN: U.slice(0, -1), SSO_ME_URL: 'http://127.0.0.1:8094/'}});
    try {
      await new Promise(r => setTimeout(r, 1200));
      const P = (m, v) => ok(n + ' ' + m, v), c = await b.newContext(o); c.setDefaultTimeout(9000); await c.addCookies([{name: 'on4g_sso', value: n, url: U}]);
      const page = async ctx => { const p = await ctx.newPage(); p.on('pageerror', e => P('pageerror ' + e.message, false)); p.on('console', m => /Content Security/.test(m.text()) && P(m.text(), false)); p.on('dialog', d => d.accept()); return p; };
      if (!shots) await c.route(/googleapis|gstatic/, r => r.abort());
      const p = await page(c), shot = (s, q = p) => shots && q.waitForTimeout(250).then(() => q.screenshot({path: `${shots}/${n}-${s}.png`})), phone = n === 'phone';
      const save = async q => { await q.click('#save'); await q.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); };
      const type = async (q, text, s) => { await q.click(`article p:has-text("${text}")`); await q.keyboard.press('End'); await q.keyboard.type(s); };
      const log = async q => { if (phone) await q.click('#more'); await q.click('#log'); await q.waitForSelector('#hist[open]'); };
      const text = q => q.evaluate(() => { const s = JSON.parse(sessionStorage['on4g-md']); return s; });
      const server = q => q.evaluate(async () => { const l = await (await fetch('/api/docs')).json(); return (await (await fetch('/api/docs/' + l[0].id)).json()); });
      const wide = q => q.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      await p.goto(U); await p.waitForSelector('#who:visible', {state: phone ? 'attached' : 'visible'});
      await p.fill('#text', '# 讀書計畫\n\n第一段寫目標。\n\n第二段寫時間。\n\n第三段不動。\n\n第四段不動。\n\n第五段不動。\n\n- [ ] 微積分 $\\int x\\,dx$\n- [ ] 物理\n\n第六段寫檢討。\n'); await p.click('#ok'); await p.click('#edit');
      // 自動存草稿，不必按儲存
      await type(p, '第一段', '每天兩小時。'); await p.waitForFunction(() => document.querySelector('#stat').textContent === '草稿已存'); let d = await server(p); P('停筆自動存成草稿', d.text.includes('每天兩小時') && !d.saved);
      P('游標沒跑掉', await p.evaluate(() => getSelection().anchorNode.data.includes('每天兩小時'))); await shot('auto'); await p.keyboard.type('加油。'); await save(p); P('按儲存記成版本', (await server(p)).saved);
      await type(p, '第二段', '改成晚上。'); await p.click('article li:has-text("物理")'); await p.keyboard.press('End'); await p.keyboard.type('第三章'); await save(p);
      // 版本紀錄
      await log(p); if (phone) { await shot('versions'); await p.click('#hlist button'); } await p.waitForSelector('#hdoc .new'); P('改動：紅綠標示', await p.locator('#hdoc .gone').count() === 2 && await p.locator('#hdoc .new').count() === 2); P('標出改的字', (await p.locator('#hdoc .new .spot').allTextContents()).join() === '改成晚上。,第三章'); P('沒改的收起來', await p.locator('#hdoc .fold').count() === 1); P('版本視窗不溢出', await wide(p));
      await p.fill('#hname', '交出去的版本'); await p.keyboard.press('Enter'); await p.waitForSelector('#hlist .named', {state: 'attached'}); await shot('diff'); await p.click('#hfull'); P('看整份', (await p.textContent('#hdoc')).includes('第六段') && !await p.locator('#hdoc .new').count());
      if (phone) await p.click('#hback'); await p.click('#hlist button >> nth=1'); await p.waitForSelector('#hback2:visible'); await p.click('#hback2'); await p.waitForSelector('#hist', {state: 'hidden'}); d = await server(p); P('還原', d.text.includes('加油。') && !d.text.includes('晚上') && d.saved && await p.locator('article:has-text("改成晚上")').count() === 0);
      await log(p); const names = await p.locator('#hlist button').allTextContents(); P('還原變成新的一版，舊的還在', names.length === 4 - 1 && names[0].startsWith('還原到') && names[1].startsWith('交出去的版本')); await p.click('#hist .x');
      // 另一台裝置改別段 → 自動合併
      const c2 = await b.newContext(o); c2.setDefaultTimeout(9000); await c2.addCookies([{name: 'on4g_sso', value: n, url: U}]); const q = await page(c2); await q.goto(U); await q.waitForSelector('#cloud .open', {state: 'attached'}); if (phone) await q.click('#menu'); await q.click('#cloud .open'); await q.click('#edit');
      await type(q, '第六段', '從另一台改。'); await save(q); await type(p, '第一段', '這台改。'); await p.waitForSelector('article p:has-text("從另一台改")'); await p.keyboard.type('接著打'); await save(p); d = await server(p); P('不同段自動合併，游標留在原地', d.text.includes('這台改。接著打\n') && d.text.includes('從另一台改。')); await shot('merged');
      // 同一段 → 問
      await type(p, '第二段', '甲'); await save(p); await type(q, '第二段', '乙'); await type(q, '第三段', '丙'); await q.click('#save'); await q.waitForSelector('#clash[open]'); await shot('clash', q); P('合併視窗列出兩邊', (await q.textContent('#cparts')).includes('乙') && (await q.textContent('#cparts')).includes('甲')); await q.click('#clash [data-p=theirs]'); await q.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); d = await server(q); P('選另一邊的，其他段照樣合進去', d.text.includes('第二段寫時間。甲\n') && d.text.includes('第三段不動。丙') && !d.text.includes('乙'));
      await type(q, '第二段', '乙'); await save(q); await type(p, '第二段', '丁'); await p.waitForSelector('#clash[open]'); await p.click('#clash [data-p=""]'); await p.waitForTimeout(300); P('等一下再決定：不蓋掉任何一邊', !(await server(p)).text.includes('丁') && await p.locator('article:has-text("丁")').count() === 1); await p.click('#save'); await p.click('#clash [data-p=both]'); await p.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); d = await server(p); P('兩段都留', d.text.includes('乙') && d.text.includes('丁'));
      // 斷線
      await c.setOffline(true); await type(p, '第五段', '斷線時寫的'); await p.waitForFunction(() => document.querySelector('#stat').textContent === '還沒存到'); await c.setOffline(false); await p.waitForFunction(() => document.querySelector('#stat').textContent === '草稿已存'); P('斷線恢復後自動補存', (await server(p)).text.includes('斷線時寫的'));
      // 分享
      await p.click('#done'); await p.waitForTimeout(500); P('完成時記成版本', (await server(p)).saved); await p.click('#share'); await p.waitForSelector('#son:visible'); await shot('share0'); await p.click('#sdays [data-d="7"]'); await p.click('#son'); await p.waitForSelector('#surl:visible'); await shot('share1'); const link = await p.inputValue('#slink'); P('有期限', /\d+月\d+日 到期/.test(await p.textContent('#sinfo'))); await p.click('#sharebox .x');
      const c3 = await b.newContext(o), v = await page(c3); if (!shots) await c3.route(/googleapis|gstatic/, r => r.abort()); await v.goto(link); await v.waitForSelector('article h1'); P('沒登入看得到分享，不能編輯', (await v.textContent('article')).includes('斷線時寫的') && !await v.isVisible('#edit') && !await v.isVisible('#new') && !await v.isVisible('#share') && await v.locator('article .katex').count() === 1); P('分享頁不溢出', await wide(v)); await shot('shared', v);
      await p.click('#edit'); await type(p, '第四段', '草稿不給看'); await p.waitForFunction(() => document.querySelector('#stat').textContent === '草稿已存'); await v.reload(); await v.waitForSelector('article h1'); P('草稿不會出現在分享頁', !(await v.textContent('article')).includes('草稿不給看')); await p.click('#done');
      await p.click('#share'); await p.waitForSelector('#soff:visible'); await p.click('#soff'); await p.waitForSelector('#son:visible'); await p.click('#sharebox .x'); await v.reload(); await v.waitForSelector('#start h2'); P('收回後打不開', (await v.textContent('#start')).includes('打不開')); await shot('gone', v);
      // 調整順序
      for (const t of ['乙文件', '丙文件']) { await p.click('#logo'); await p.fill('#text', '# ' + t + '\n\n內容'); await p.click('#ok'); await p.click('#edit'); await save(p); await p.click('#done'); }
      if (phone) await p.click('#menu'); await p.waitForTimeout(250); const order = async q => (await q.locator('#cloud .open').evaluateAll(l => l.map(x => x.firstChild.data[0]))).join(''), srv2 = () => p.evaluate(async () => (await (await fetch('/api/docs')).json()).map(d => d.name[0]).join(''));
      P('新的在最上面', await order(p) === '丙乙讀'); const g = await p.locator('#cloud .grip >> nth=0').boundingBox(), l = await p.locator('#cloud .file >> nth=2').boundingBox(), x = g.x + g.width / 2, y0 = g.y + g.height / 2, y1 = l.y + l.height / 2 + 8;
      if (phone) { const cdp = await c.newCDPSession(p), t = (type, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: y ? [{x, y}] : []}); await t('touchStart', y0); for (let i = 1; i <= 8; i++) await t('touchMove', y0 + (y1 - y0) * i / 8); await shot('drag'); await t('touchEnd'); }
      else { await p.mouse.move(x, y0); await p.mouse.down(); await p.mouse.move(x, y1, {steps: 8}); await shot('drag'); await p.mouse.up(); }
      await p.waitForTimeout(300); P('拖到最下面', await order(p) === '乙讀丙' && await srv2() === '乙讀丙'); await p.locator('#cloud .grip >> nth=2').focus(); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300); P('鍵盤上移', await order(p) === '丙乙讀' && await srv2() === '丙乙讀');
      await p.locator('#cloud .grip >> nth=2').focus(); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('#cloud .open').length === 3); P('重新整理後順序還在', await order(p) === '讀丙乙');
      for (const t of [1, 1]) { if (phone && !await p.evaluate(() => document.body.classList.contains('nav'))) await p.click('#menu'); await p.click('#cloud .del >> nth=1'); await p.waitForTimeout(300); } await p.click('#btrash'); await p.waitForSelector('.trow'); for (const t of [1, 1]) { const k = await p.locator('.trow').count(); await p.click('.trow .bad'); await p.click('.trow .bad'); await p.waitForFunction(k => document.querySelectorAll('.trow').length < k, k); } await p.click('#trash .x');
      // 刪除、救回、永久刪除
      if (phone) await p.click('#menu'); await p.click('#cloud .del'); await p.waitForFunction(() => !document.querySelector('#cloud .open')); await p.click('#btrash'); await p.waitForSelector('.trow'); await shot('trash'); await p.click('.trow button >> nth=0'); await p.waitForFunction(() => !document.querySelector('.trow')); P('救回來', (await server(p)).text.includes('草稿不給看')); await p.click('#trash .x');
      if (phone) await p.click('#menu'); await p.click('#cloud .del'); await p.waitForFunction(() => !document.querySelector('#cloud .open')); await p.click('#btrash'); await p.click('.trow .bad'); await p.click('.trow .bad'); await p.waitForFunction(() => !document.querySelector('.trow')); P('永久刪除後連 git 都沒有', fs.readdirSync(T + '/repos').every(d => !require('child_process').execFileSync('git', ['-C', T + '/repos/' + d, 'cat-file', '--batch-all-objects', '--batch-check']).length));
    } catch (e) { ok(n + ' ' + e.message.slice(0, 400), false); if (shots) for (const x of b.contexts()) for (const y of x.pages()) await y.screenshot({path: `${shots}/${n}-FAIL${b.contexts().indexOf(x)}.png`}).catch(() => {}); } finally { srv.kill(); fs.rmSync(T, {recursive: true}); }
  };
  await Promise.all([run('phone', '8092', devices['iPhone 13']), run('pc', '8093', {viewport: {width: 1280, height: 800}})]);
  await b.close(); sso.close(); console.log(fails ? fails + ' 項失敗' : '全部通過'); process.exit(fails ? 1 : 0);
})();
