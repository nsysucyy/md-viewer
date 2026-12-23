// node md/test/editor.js [更多 .md…]：排版編輯器的行為，以及「沒動過的段落原樣保留」
const {chromium} = require('playwright'), {spawn} = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const T = fs.mkdtempSync(os.tmpdir() + '/mde-'), U = 'http://localhost:8097/'; let fails = 0, n = 0, now = '';
const eq = (name, got, want) => { n++; if (got !== want) { fails++; console.log('FAIL', name, '\n  得到', JSON.stringify(got), '\n  應為', JSON.stringify(want)); } };
const sso = require('http').createServer((q, r) => r.end(JSON.stringify({authenticated: true, username: 'amy'}))).listen(8096);
const srv = spawn('python3', [path.join(__dirname, '../serve.py')], {env: {...process.env, MD_BIND: '127.0.0.1', MD_PORT: '8097', MD_DB: T + '/t.sqlite', MD_ORIGIN: 'http://localhost:8097', SSO_ME_URL: 'http://127.0.0.1:8096/'}});
(async () => {
  await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch(), c = await b.newContext({viewport: {width: 1200, height: 800}}), p = await c.newPage(); c.setDefaultTimeout(5000);
  await c.addCookies([{name: 'on4g_sso', value: 'x', url: U}]);
  p.on('pageerror', e => { fails++; console.log('FAIL pageerror', e.stack.slice(0, 400)); }); p.on('console', m => { if (/Content Security/.test(m.text()) && now !== '跨段刪除') { /* 跨段刪除時 Chrome 自己會加 style，被 CSP 擋掉正好 */ fails++; console.log('FAIL', m.text().slice(0, 300), now); } }); p.on('dialog', d => d.accept());
  await c.route(/googleapis|gstatic/, r => r.abort());
  await p.goto(U); await p.waitForSelector('#who:visible');
  const open = async t => { await p.evaluate(t => { document.querySelector('#bpaste').click(); document.querySelector('#text').value = t; document.querySelector('#ok').click(); document.querySelector('#edit').click(); }, t); };
  const src = () => p.evaluate(() => { Visual.flush(); return Visual.dump(); });
  // 把游標放到某段文字的某一側（或選取它）
  const at = (text, how = 'end') => p.evaluate(([text, how]) => { const a = document.querySelector('article'); a.focus(); const w = document.createTreeWalker(a, 4); while (w.nextNode()) { const i = w.currentNode.data.indexOf(text); if (i >= 0 && !w.currentNode.parentElement.closest('.math')) { const s = getSelection(); s.setBaseAndExtent(w.currentNode, how === 'end' ? i + text.length : i, w.currentNode, how === 'start' ? i : i + text.length); return; } } throw Error('找不到 ' + text); }, [text, how]);
  const run = async (name, text, fn, want) => { now = name; await open(text); try { await fn(); eq(name, await src(), want); } catch (e) { fails++; console.log('FAIL', name, e.message.slice(0, 900)); } };
  const key = k => p.keyboard.press(k), type = t => p.keyboard.type(t), cmd = c => p.click(`#tools [data-c=${c}]`);
  const files = [path.join(__dirname, '../README.md'), ...process.argv.slice(2)];
  // 1. 原樣保留
  const tricky = ['# a\nb\nc\n\n\n\n* x\n* y\n    * z\n\n1) q\n2) w\n\n[r]: http://a.b "t"\n\n看 [字][r]。\n\n<!-- 註解 -->\n\nTitle\n===\n\n    code\n\n~~~js\n1\n~~~\n\n<details>\n<summary>s</summary>\n\n**b**\n\n</details>\n\n| a | b |\n|:-|-:|\n| 1 | `x\\|y` |\n\n***\n尾', '---\nt: 1\n---\n\n# x\n\ny\n', '\n\n前面空白\n\n', '$$\na^2\n$$\n接著 $x$ 和 \\(y\\)\n\n\\[ z \\]\n\n```math\nq\n```\n'];
  const all = [...tricky.map((t, i) => ['tricky' + i, t]), ...files.map(f => [path.basename(path.dirname(f)) + '/' + path.basename(f), fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')])];
  for (const [name, t] of all) {
    const r = await p.evaluate(t => { document.querySelector('#bpaste').click(); document.querySelector('#text').value = t; document.querySelector('#ok').click(); document.querySelector('#edit').click(); if (!Visual.on) return {off: true};
      const same = Visual.dump() === t; Visual.commit(); const clean = document.querySelector('#save').textContent;
      const a = document.querySelector('article'), e = [...a.children].find(x => x.tagName === 'P' && x.textContent.trim() && x.dataset.g); if (!e) return {same}; const g = +e.dataset.g; e.append('改'); Visual.commit(); const out = Visual.dump();
      // 除了這一段以外，前後綴都要相同
      let i = 0; while (i < t.length && out[i] === t[i]) i++; let j = 0; while (j < t.length - i && out.at(-1 - j) === t.at(-1 - j)) j++;
      return {same, changed: t.slice(i, t.length - j), len: e.textContent.length, out: out.slice(i, out.length - j)}; }, t);
    eq(name + ' 原樣', r.off ? 'off' : r.same, true); if (r.changed != null) { n++; if (r.changed.split(/\n\s*\n/).length > 1) { fails++; console.log('FAIL', name, '改動超出一段', JSON.stringify(r).slice(0, 400)); } }
  }
  eq('CRLF 原樣', await p.evaluate(() => { const t = '# x\r\n\r\ny\r\n'; return Visual.load(t) && Visual.dump() === t; }), true);
  // 2. 每一種區塊改寫後再解析，畫面要一樣（全部強制重轉）
  for (const [name, t] of all) {
    const r = await p.evaluate(t => { document.querySelector('#bpaste').click(); document.querySelector('#text').value = t; document.querySelector('#ok').click(); document.querySelector('#edit').click(); if (!Visual.on) return [];
      const tx = h => { const d = document.createElement('div'); d.append(h); for (const m of d.querySelectorAll('.math')) m.replaceWith('«' + m.dataset.tex + '»'); for (const b of d.querySelectorAll('br')) b.replaceWith(' '); return [...d.querySelectorAll('*')].map(x => ({B: 'STRONG', I: 'EM'})[x.tagName] || x.tagName).filter(x => !/^(P|SPAN|THEAD|TBODY)$/.test(x)).join() + '|' + d.textContent.replace(/\s+/g, ' ').trim(); };
      const bad = []; for (const e of document.querySelector('article').children) { if (e.matches('.island') || !e.textContent.trim()) continue; const md = Visual.toMd(e), f = document.createElement('template'); f.innerHTML = DOMPurify.sanitize(marked.parse(md)); const x = tx(e.cloneNode(true)), y = tx(f.content); if (x !== y) bad.push([md.slice(0, 300), x.slice(0, 300), y.slice(0, 300)]); } return bad; }, t);
    n++; if (r.length) { fails++; console.log('FAIL', name, '轉換後不同', r.length, '處\n', r.slice(0, 3).map(x => x.join('\n   ')).join('\n --\n')); }
  }
  // 3. 編輯行為
  await run('改段落', '# t\n\n第一段\n\n* 甲\n* 乙\n', async () => { await at('第一段'); await type('好'); }, '# t\n\n第一段好\n\n* 甲\n* 乙\n');
  await run('Enter 分段', 'abcd\n\nz\n', async () => { await at('ab'); await key('Enter'); await type('X'); }, 'ab\n\nXcd\n\nz\n');
  await run('標題後 Enter 變內文', '# 標題\n', async () => { await at('標題'); await key('Enter'); await type('內文'); }, '# 標題\n\n內文\n');
  await run('粗體', 'a bcd e\n', async () => { await at('bcd', 'sel'); await key('Control+b'); }, 'a **bcd** e\n');
  await run('粗體再按取消', 'a **bcd** e\n', async () => { await at('bcd', 'sel'); await cmd('bold'); }, 'a bcd e\n');
  await run('標點粗體', '注意：內容\n', async () => { await at('注意：', 'sel'); await cmd('bold'); }, '<strong>注意：</strong>內容\n');
  await run('斜體刪除線', 'a b c\n', async () => { await at('a', 'sel'); await cmd('italic'); await at('c', 'sel'); await cmd('strike'); }, '*a* b ~~c~~\n');
  await run('行內程式碼', 'run ls now\n', async () => { await at('ls', 'sel'); await cmd('code'); }, 'run `ls` now\n');
  await run('H2 開關', 'x\n\ny\n', async () => { await at('x'); await cmd('h2'); }, '## x\n\ny\n');
  await run('H2 關', '## x\n\ny\n', async () => { await at('x'); await cmd('h2'); }, 'x\n\ny\n');
  await run('清單', 'a\n\nb\n', async () => { await p.evaluate(() => { const a = document.querySelector('article'); a.focus(); getSelection().setBaseAndExtent(a.children[0].firstChild, 0, a.children[1].firstChild, 1); }); await cmd('ul'); }, '- a\n- b\n');
  await run('清單 Enter 與離開', '- a\n', async () => { await at('a'); await key('Enter'); await type('b'); await key('Enter'); await key('Enter'); await type('c'); }, '- a\n- b\n\nc\n');
  await run('清單 Tab 縮排', '1. a\n2. b\n', async () => { await at('b'); await key('Tab'); }, '1. a\n   1. b\n');
  await run('Shift+Tab', '- a\n  - b\n- c\n', async () => { await at('b'); await key('Shift+Tab'); }, '- a\n- b\n- c\n');
  await run('ul 變 ol', '- a\n- b\n', async () => { await at('b'); await cmd('ol'); }, '1. a\n2. b\n');
  await run('取消清單中間一項', '- a\n- b\n- c\n', async () => { await at('b'); await cmd('ul'); }, '- a\n\nb\n\n- c\n');
  await run('待辦勾選', '- [ ] a\n- [x] b\n', async () => { await p.click('article input >> nth=0'); }, '- [x] a\n- [x] b\n');
  await run('待辦 Enter', '- [x] a\n', async () => { await at('a'); await key('Enter'); await type('b'); }, '- [x] a\n- [ ] b\n');
  await run('待辦按鈕', 'a\n', async () => { await at('a'); await cmd('task'); }, '- [ ] a\n');
  await run('引用', 'a\n', async () => { await at('a'); await cmd('quote'); await key('Enter'); await type('b'); await key('Enter'); await key('Enter'); await type('c'); }, '> a\n>\n> b\n\nc\n');
  await run('程式碼區塊', '```js\nlet a = 1;\n```\n\nx\n', async () => { await at(';'); await key('Enter'); await type('b'); await key('Enter'); await type('<c>'); }, '```js\nlet a = 1;\nb\n<c>\n```\n\nx\n');
  await run('空白文件＋捷徑', '佔位', async () => { await at('佔位'); await key('Control+a'); await key('Backspace'); await type('# 大'); await key('Enter'); await type('- a'); await key('Enter'); await type('b'); await key('Enter'); await key('Enter'); await type('[] c'); await key('Enter'); await key('Enter'); await type('> q'); await key('Enter'); await key('Enter'); await type('```py'); await key('Enter'); await type('x = 1'); await key('Enter'); await key('Enter'); await type('---'); await key('Enter'); await type('完'); }, '# 大\n\n- a\n- b\n\n- [ ] c\n\n> q\n\n```py\nx = 1\n```\n\n---\n\n完');
  await run('行內捷徑', 'x', async () => { await at('x'); await type(' **粗** 後 `c` 和 $a^2$ 尾'); }, 'x **粗** 後 `c` 和 $a^2$ 尾');
  await run('打星號不誤判', 'x', async () => { await at('x'); await type(' 2 * 3 * 4 #1 _a'); }, 'x 2 \\* 3 \\* 4 #1 \\_a');
  await run('刪到行首', '## h\n', async () => { await at('h', 'start'); await key('Backspace'); }, 'h\n');
  await run('合併段落', 'a\n\nb\n\nc\n', async () => { await at('b', 'start'); await key('Backspace'); }, 'ab\n\nc\n');
  await run('接到清單後面', '- a\n- b\n\nc\n', async () => { await at('c', 'start'); await key('Backspace'); await type('X'); }, '- a\n- bXc\n');
  await run('刪分隔線', 'a\n\n---\n\nb\n', async () => { await at('b', 'start'); await key('Backspace'); }, 'a\n\nb\n');
  await run('跨段刪除', 'abc\n\n- def\n\nz\n', async () => { await p.evaluate(() => { const a = document.querySelector('article'); a.focus(); getSelection().setBaseAndExtent(a.children[0].firstChild, 1, a.querySelector('li').firstChild, 1); }); await key('Delete'); }, 'aef\n\nz\n');
  await run('復原重做', 'a\n', async () => { await at('a'); await type('1'); await p.waitForTimeout(400); await type('2'); await p.waitForTimeout(400); await cmd('h1'); await key('Control+z'); await key('Control+z'); await type('9'); }, 'a19\n');
  await run('全部復原＝原檔', '*  a\n*  b\n\nz **y**\n', async () => { await at('a'); await type('1'); await cmd('ol'); await key('Control+z'); await key('Control+z'); }, '*  a\n*  b\n\nz **y**\n');
  await run('公式旁打字保留公式', '已知 $x_1$ 是\n', async () => { await at('是'); await type('根'); }, '已知 $x_1$ 是根\n');
  await run('公式後復原', '$$\nx\n$$\n\na\n', async () => { await at('a'); await type('b'); await p.waitForTimeout(400); await key('Control+z'); eq('公式有重畫', await p.locator('article .katex').count(), 1); }, '$$\nx\n$$\n\na\n');
  await run('插入公式', 'a b\n', async () => { await at('a '); await cmd('math'); await p.fill('#bm', '\\frac{1}{2}'); eq('公式預覽', await p.locator('#bshow .mfrac').count(), 1); await p.click('#bok'); }, 'a $\\frac{1}{2}$b\n');
  await run('改公式', '前 $x$ 後\n', async () => { await p.click('article .math'); await p.fill('#bm', 'y'); await p.click('#bok'); }, '前 $y$ 後\n');
  await run('獨立公式', 'a\n\nb\n', async () => { await at('a'); await cmd('math'); await p.fill('#bm', 'E=mc^2'); await p.check('#bbig'); await p.click('#bok'); }, 'a\n\n$$\nE=mc^2\n$$\n\nb\n');
  await run('連結', 'go here\n', async () => { await at('here', 'sel'); await key('Control+k'); await p.fill('#b1', 'onlte.com'); await p.click('#bok'); }, 'go [here](https://onlte.com)\n');
  await run('改連結', '[a](http://x.y) b\n', async () => { await at('a'); await cmd('link'); await p.fill('#b1', '中 文.md'); await p.click('#bok'); }, '[a](<中 文.md>) b\n');
  await run('擋 javascript 連結', 'here\n', async () => { await at('here', 'sel'); await cmd('link'); await p.fill('#b1', 'javascript:alert(1)'); await p.click('#bok'); await p.click('#bno'); }, 'here\n');
  await run('表格', 'a\n\nb\n', async () => { await at('a'); await cmd('table'); await type('H'); await key('Tab'); await key('Tab'); await key('Tab'); await type('x|y'); await cmd('row'); await type('2'); await cmd('delcol'); }, 'a\n\n| 標題2 | 標題3 |\n| --- | --- |\n|  |  |\n|  |  |\n|  |  |\n\nb\n');
  await run('改表格對齊保留', '|a|b|\n|:-|-:|\n|1|2|\n', async () => { await at('2'); await type('3'); await key('Tab'); await type('n'); }, '| a | b |\n| :--- | ---: |\n| 1 | 23 |\n| n |  |\n');
  const paste = (plain, html) => p.evaluate(([a, h]) => { const d = new DataTransfer(); d.setData('text/plain', a); if (h) d.setData('text/html', h); document.querySelector('article').dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); }, [plain, html]);
  await run('貼 Markdown', 'ab\n\nz\n', async () => { await at('a'); await paste('# T\n\n- x\n- $y$'); }, 'a\n\n# T\n\n- x\n- $y$\n\nb\n\nz\n');
  await run('貼一行字', 'ab\n', async () => { await at('a'); await paste('中'); }, 'a中b\n');
  await run('貼網頁內容', 'a\n', async () => { await at('a'); await paste('Hi x', '<div style="color:red"><p>Hi <b onclick="alert(1)">x</b></p><script>1</script><p>two</p></div>'); }, 'a\n\nHi **x**\n\ntwo\n');
  await run('連結定義刪不掉', '[a][r] b\n\n[r]: http://x.y\n\nz\n', async () => { await at(' b'); await type('!'); }, '[a](http://x.y) b!\n\n[r]: http://x.y\n\nz\n');
  const cdp = await c.newCDPSession(p), ime = async (parts, done) => { for (const t of parts) { await cdp.send('Input.imeSetComposition', {text: t, selectionStart: t.length, selectionEnd: t.length}); await p.waitForTimeout(150); } await cdp.send('Input.insertText', {text: done}); };
  await run('注音組字', '- 甲\n\n尾\n', async () => { await at('甲'); await key('Enter'); await ime(['ㄋ', 'ㄋㄧ', 'ㄋㄧˇ'], '你'); await ime(['ㄏ', 'ㄏㄠˇ'], '好'); await p.waitForTimeout(450); await ime(['ㄇ'], '嗎'); }, '- 甲\n- 你好嗎\n\n尾\n');
  await run('組字後捷徑與粗體', '甲\n', async () => { await at('甲'); await key('Enter'); await type('## '); await ime(['ㄅㄧ', 'ㄅㄧㄠ'], '標題'); await key('Enter'); await type('**'); await ime(['ㄘㄨ'], '粗'); await type('**'); await ime(['ㄒㄧ'], '細'); }, '甲\n\n## 標題\n\n**粗**細\n');
  // 4. 切換原始碼、存檔、重新整理
  await open('# 存\n\n內容\n'); await at('內容'); await type('A'); await p.click('#ms'); eq('切到原始碼', await p.inputValue('#ed'), '# 存\n\n內容A\n'); await p.fill('#ed', '# 存\n\n內容AB $z$\n'); await p.click('#mv'); await at('內容AB'); await type('C'); await key('Control+s');
  await p.waitForFunction(() => document.querySelector('#save').textContent === '已儲存'); eq('存檔內容', await p.evaluate(async () => { const l = await (await fetch('/api/docs')).json(); return (await (await fetch('/api/docs/' + l[0].id)).json()).text; }), '# 存\n\n內容ABC $z$\n');
  await p.reload(); await p.waitForSelector('.visual article .katex'); eq('重新整理後', await src(), '# 存\n\n內容ABC $z$\n'); await p.click('#done'); eq('完成後不可編輯', await p.getAttribute('article', 'contenteditable'), 'false');
})().catch(e => { fails++; console.log('FAIL', e.message.slice(0, 500)); }).finally(() => { srv.kill(); console.log(fails ? `${fails} 項失敗／${n}` : `全部通過 ${n}`); fs.rmSync(T, {recursive: true}); process.exit(fails ? 1 : 0); });
