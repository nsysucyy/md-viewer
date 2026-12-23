// node md/test/search.js [截圖資料夾]：搜尋：沒打開過的文件也找得到
const {chromium, devices} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const shots = process.argv[2]; let fails = 0; const ok = (n, v) => { if (!v) fails++; console.log(v ? 'PASS' : 'FAIL', n); };
const sso = require('http').createServer((q, r) => { const u = /on4g_sso=(\w+)/.exec(q.headers.cookie || '')?.[1]; r.end(JSON.stringify({authenticated: !!u, username: u})); }).listen(8029);
(async () => {
  const b = await chromium.launch();
  const run = async (n, port, o) => {
    const T = fs.mkdtempSync(os.tmpdir() + '/mds-'), U = `http://localhost:${port}/`, phone = n === 'phone', pages = [];
    const srv = spawn('python3', [path.join(__dirname, '../serve.py')], {env: {...process.env, MD_BIND: '127.0.0.1', MD_PORT: port, MD_DB: T + '/t.sqlite', MD_ORIGIN: U.slice(0, -1), SSO_ME_URL: 'http://127.0.0.1:8029/'}});
    try {
      await new Promise(r => setTimeout(r, 1200));
      const P = (m, v) => ok(n + ' ' + m, v), user = async (name, inside) => {
        const c = await b.newContext(o); c.setDefaultTimeout(9000); if (inside) await c.addCookies([{name: 'on4g_sso', value: name, url: U}]); if (!shots) await c.route(/googleapis|gstatic/, r => r.abort());
        await c.route(/sso\.onlte\.com/, async r => { await c.addCookies([{name: 'on4g_sso', value: name, url: U}]); r.fulfill({status: 302, headers: {location: new URL(r.request().url()).searchParams.get('redirect')}}); });
        const p = await c.newPage(); pages.push(p); p.on('pageerror', e => P(name + ' pageerror ' + e.message, false)); p.on('console', m => /Content Security/.test(m.text()) && P(m.text(), false)); p.on('dialog', d => d.accept()); return p; };
      const shot = (s, q) => shots && q.waitForTimeout(250).then(() => q.screenshot({path: `${shots}/${n}-${s}.png`})), wide = q => q.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const type = async (q, text, s) => { await q.click(`article p:has-text("${text}")`); await q.keyboard.press('End'); await q.keyboard.type(s); }, art = q => q.textContent('article');
      const a = await user('amy', true), long = Array.from({length: 60}, (_, k) => '第 ' + k + ' 段').join('\n\n'), nav = async () => { if (phone) { await a.click('#menu'); await a.waitForTimeout(300); } }, names = () => a.locator('#cloud .open').evaluateAll(l => l.map(x => x.firstChild.textContent)), look = async q => { await a.fill('#q', q); await a.waitForFunction(() => !/還在找/.test(document.querySelector('#cloud').textContent)); await a.waitForTimeout(350); };
      await a.goto(U); await a.waitForFunction(() => document.querySelector('#who').textContent); await a.evaluate(async long => { for (const [name, text, folder] of [['微積分.md', '# 微積分\n\n' + long + '\n\n- [ ] 期末考要複習 Fourier 級數\n\n<b onclick=alert(1)>fourier</b>\n', '大二'], ['普物.md', '# 普物\n\n電磁學\n', '大二'], ['菜單.md', '# 菜單\n\n牛肉麵\n', '']]) await fetch('/api/docs', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, text, folder, commit: true})}); }, long); await a.reload(); await a.waitForSelector('#cloud .folder', {state: 'attached'}); await nav();
      await look('fourier'); P('沒打開過的也搜得到內容', (await names()).join() === '微積分.md'); P('顯示找到的那一句', await a.textContent('#cloud .snip') === '期末考要複習 Fourier 級數' && await a.textContent('#cloud .snip mark') === 'Fourier' && (await a.textContent('#cloud .open')).includes('2 處')); await shot('hit', a); P('不溢出', await wide(a));
      await look('學'); P('換字重找 ' + await names(), (await names()).join() === '普物.md'); await look('菜單'); P('檔名也算', (await names()).join() === '菜單.md'); await look('找不到的字'); P('真的沒有才說沒有', (await a.textContent('#cloud')).includes('沒有符合的檔案'));
      await look('fourier'); await a.click('#cloud .open'); await a.waitForSelector('article mark.now'); await a.waitForTimeout(400); P('打開就停在找到的地方', await a.evaluate(() => { const r = document.querySelector('article mark.now').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight && document.querySelector('main').scrollTop > 200; })); P('手機的選單會收起來', !await a.evaluate(() => document.body.classList.contains('nav'))); await shot('open', a);
      // 中文輸入法選字中不送出；連不上時講清楚，再試就好
      let sent = []; await a.route('**/api/search', r => { sent.push(r.request().postData()); r.continue(); }); await nav(); await a.evaluate(() => { const q = document.querySelector('#q'); q.value = 'ㄋㄧ'; q.dispatchEvent(new InputEvent('input', {isComposing: true, bubbles: true})); }); await a.waitForTimeout(400); const before = sent.length; await a.evaluate(() => { const q = document.querySelector('#q'); q.value = '牛肉'; q.dispatchEvent(new CompositionEvent('compositionend')); }); await a.waitForFunction(() => /菜單/.test(document.querySelector('#cloud').textContent)); P('選字完才找', before === 0 && sent.length === 1 && sent[0].includes('牛肉'));
      await a.unroute('**/api/search'); await a.route('**/api/search', r => r.abort()); await a.fill('#q', '電磁'); await a.waitForFunction(() => /暫時搜不到/.test(document.querySelector('#cloud').textContent)); P('連不上會說', true); await a.unroute('**/api/search'); await a.fill('#q', ''); await a.waitForTimeout(300); await look('電磁'); P('恢復後找得到', (await names()).join() === '普物.md');
      await a.fill('#q', ''); await a.waitForTimeout(350); P('清掉就回到原本的清單', await a.locator('#cloud .folder').count() === 2 && !await a.locator('#cloud .snip').count());
    } catch (e) { ok(n + ' ' + e.stack.slice(0, 600), false); if (shots) for (const [i, y] of pages.entries()) await y.screenshot({path: `${shots}/${n}-FAIL${i}.png`}).catch(() => {}); } finally { srv.kill(); fs.rmSync(T, {recursive: true}); }
  };
  await Promise.all([run('phone', '8027', devices['iPhone 13']), run('pc', '8028', {viewport: {width: 1280, height: 800}})]);
  await b.close(); sso.close(); console.log(fails ? fails + ' 項失敗' : '全部通過'); process.exit(fails ? 1 : 0);
})();
