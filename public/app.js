'use strict';
{
const $ = s => document.querySelector(s), art = $('article'), main = $('main'), ed = $('#ed'), KEY = 'on4g-md';
const SAMPLE = {path: '使用說明.md', text: `# 使用說明

按右上角的 **開啟檔案** 選 \`.md\`，就會像這頁一樣排版好。這份說明本身就是一個 Markdown 檔。

## 三種打開方式

1. **開啟檔案**：可以一次選好幾個。
2. **資料夾**：整個專案一起讀，文件之間的連結和圖片都能用。
3. **貼上**：把原始碼貼進來直接看。

電腦上也可以把檔案或資料夾拖進視窗。

> 沒登入時，內容只在這個分頁裡讀，不會上傳，關掉就清掉。

## 編輯和存檔

按 **編輯** 會請你用 on4g 帳號登入。存好的文件放在「我的文件」，只有你自己看得到，換一台裝置登入也在。

## 看文件的時候

| 想做的事 | 怎麼做 |
|---|---|
| 跳到某一節 | 點清單裡的「大綱」 |
| 找一個詞 | 用搜尋框，會找所有打開的檔案 |
| 看原始碼 | 按「原始碼」 |
| 字太小 | 按「A＋」 |

## 支援的格式

- [x] 表格、待辦清單、刪除線
- [x] 程式碼上色與複製
- [x] UTF-8 與 Big5 編碼
- [ ] 數學公式與 Mermaid 圖（目前顯示原文）

\`\`\`python
def hello(name):
    # 程式碼右上角可以複製
    return f"你好，{name}"
\`\`\`
`};
let files = [], cloud = [], me = null, owner = null, cur = '', editing = false, raw = false, fs = 17, marks = [], at = -1, heads = [], timer;
const pics = new Map();

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const say = t => { const s = $('#say'); s.textContent = t; s.hidden = false; clearTimeout(timer); timer = setTimeout(() => s.hidden = true, 3500); };
const copy = t => navigator.clipboard.writeText(t).then(() => say('已複製'), () => say('瀏覽器不允許複製，請長按選取'));
const nav = on => { document.body.classList.toggle('nav', on); $('#menu').setAttribute('aria-expanded', on); };
const keyOf = f => f.id ? 'id:' + f.id : f.key, now = () => [...files, ...cloud].find(f => keyOf(f) === cur);
// sessionStorage：關掉分頁就清掉（公用電腦也安全）；登入來回跳轉時內容還在
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({files, drafts: cloud.filter(f => f.dirty), owner, cur, editing})); return true; } catch { return false; } };
const isMd = p => /\.(md|markdown|mdown|mkd|mdx|txt)$/i.test(p), isPic = p => /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(p);

// 相對路徑：先照所在資料夾找，再從專案根目錄找，最後只比檔名
function find(href, has, all) {
  let p; try { p = decodeURIComponent(new URL(href, 'http://x/' + now().path.split('/').map(encodeURIComponent).join('/')).pathname).slice(1); } catch { return; }
  if (has(p)) return p;
  const root = now().path.split('/')[0] + '/' + p; if (has(root)) return root;
  const same = all().filter(x => x.split('/').pop() === p.split('/').pop());
  return same.length === 1 ? same[0] : undefined;
}
const isRel = h => h && !/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(h);

function render() {
  const f = now(); if (!f) { cur = ''; editing = false; }
  $('#start').hidden = !!f; $('#doc').hidden = !f;
  document.body.classList.toggle('editing', editing); if (!editing) { document.body.classList.remove('prev'); $('#view').textContent = '預覽'; }
  for (const [id, on] of [['path', !editing], ['name', editing], ['src', !editing], ['copy', !editing], ['edit', !editing], ['done', editing], ['save', editing], ['view', editing], ['ed', editing]]) $('#' + id).hidden = !on;
  $('#path').textContent = f ? f.path + (f.dirty ? '（未儲存）' : '') : ''; $('#src').setAttribute('aria-pressed', raw);
  if (f && editing) { if (ed.value !== f.text) ed.value = f.text; if ($('#name').value !== f.path) $('#name').value = f.path; mark(); }
  body(); list();
}
function body() {
  const f = now();
  art.replaceChildren(); heads = [];
  if (f && raw && !editing) { const p = el('pre', '', f.text); p.id = 'raw'; art.append(p); }
  else if (f) {
    let text = f.text; const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(text);
    if (fm) text = text.slice(fm[0].length);
    art.append(DOMPurify.sanitize(marked.parse(text, {gfm: true}), {RETURN_DOM_FRAGMENT: true, SANITIZE_NAMED_PROPS: true, FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'video', 'audio', 'dialog'], FORBID_ATTR: ['style', 'srcset']}));
    if (fm) { const d = el('details'); d.append(el('summary', '', '文件屬性'), el('pre', '', fm[1])); art.prepend(d); }
    dress();
  }
  outline(); find2();
}
function dress() {
  const seen = {};
  heads = [...art.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  for (const h of heads) {
    let s = h.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen[s] = (seen[s] ?? -1) + 1; h.dataset.slug = n ? s + '-' + n : s;
  }
  for (const i of art.querySelectorAll('input')) i.type === 'checkbox' ? i.disabled = true : i.remove();
  for (const t of art.querySelectorAll('table')) { const w = el('div', 'scroll'); t.replaceWith(w); w.append(t); }
  for (const p of art.querySelectorAll('pre')) {
    const c = p.querySelector('code'), lang = c && /language-([\w+#-]+)/.exec(c.className)?.[1];
    if (lang && hljs.getLanguage(lang) && c.textContent.length < 60000) hljs.highlightElement(c);
    const w = el('div', 'code'), b = el('button', '', '複製'); b.onclick = () => copy(p.textContent);
    p.replaceWith(w); w.append(p, b);
  }
  for (const i of art.querySelectorAll('img')) {
    const src = i.getAttribute('src'), k = isRel(src) && find(src, p => pics.has(p), () => [...pics.keys()]);
    const fail = () => i.replaceWith(el('span', 'noimg', '圖片無法顯示：' + (i.alt || src || '')));
    if (k) { i.onerror = fail; i.src = pics.get(k); } else if (isRel(src) || !src) fail(); else { i.onerror = fail; i.src = src; }
  }
  for (const a of art.querySelectorAll('a[href]')) if (/^https?:/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
}
function jump(id) {
  try { id = decodeURIComponent(id); } catch {}
  const t = heads.find(h => h.dataset.slug === id.toLowerCase()) || document.getElementById('user-content-' + id) || art.querySelector('[name="user-content-' + CSS.escape(id) + '"]');
  t ? t.scrollIntoView() : say('找不到這個段落');
}
async function open(key) {
  let f = [...files, ...cloud].find(x => keyOf(x) === key); if (!f) return;
  if (f.text == null) try { Object.assign(f, await api('GET', '/' + f.id)); f.path = f.name; } catch (e) { return say(e.message); }
  cur = key; raw = editing = false; render(); main.scrollTop = 0; save();
}
art.onclick = e => {
  const a = e.target.closest('a[href]'); if (!a) return;
  const h = a.getAttribute('href');
  if (h[0] === '#') { e.preventDefault(); h.length > 1 ? jump(h.slice(1)) : main.scrollTop = 0; }
  else if (isRel(h)) {
    e.preventDefault();
    const all = [...files, ...cloud], p = find(h, x => all.some(f => f.path === x), () => all.map(f => f.path));
    if (!p) return say('「' + h + '」還沒打開，用「資料夾」一起讀就能連過去');
    const i = h.indexOf('#'); open(keyOf(all.find(f => f.path === p))).then(() => { if (i > 0) jump(h.slice(i + 1)); });
  }
};

const count = (t, q) => t.toLowerCase().split(q).length - 1, query = () => $('#q').value.trim().toLowerCase();
function list() {
  const q = query();
  for (const [box, all, mine] of [[$('#files'), files], [$('#cloud'), cloud, true]]) {
    box.replaceChildren();
    for (const f of all) {
      const n = q ? count(f.text || '', q) + count(f.path, q) : 0; if (q && !n) continue;
      const on = keyOf(f) === cur, row = el('div', 'file' + (on ? ' on' : '')), b = el('button', 'open', f.path.split('/').pop()), d = el('button', 'del', '✕');
      const sub = [f.path.split('/').slice(0, -1).join('/'), f.dirty && '未儲存', mine && new Date(f.updated * 1000).toLocaleDateString('zh-TW'), q && n + ' 處'].filter(Boolean).join(' · ');
      if (sub) b.append(el('small', '', sub));
      if (on) b.setAttribute('aria-current', 'true');
      b.onclick = () => { open(keyOf(f)); if (!query()) nav(false); };
      d.setAttribute('aria-label', (mine ? '刪除 ' : '移除 ') + f.path);
      d.onclick = async () => {
        if (mine) { if (!confirm('刪除「' + f.path + '」？刪了就救不回來。')) return; try { await api('DELETE', '/' + f.id, {}); } catch (e) { if (e.status !== 404) return say(e.message); } cloud = cloud.filter(x => x !== f); }
        else if (f.dirty && !confirm('「' + f.path + '」有還沒儲存的修改，要移除嗎？')) return;
        else files = files.filter(x => x !== f);
        render(); save();
      };
      row.append(b, d); box.append(row);
    }
    if (!box.children.length) box.append(el('p', '', q ? '沒有符合的檔案' : '還沒有存任何文件'));
  }
  $('#localbox').hidden = !files.length; $('#cloudbox').hidden = !me; $('#who').hidden = !me; $('#who').textContent = me || '';
}
function outline() {
  const box = $('#toc'), min = Math.min(...heads.map(h => +h.tagName[1])); box.replaceChildren();
  $('#tochead').hidden = !heads.length;
  heads.forEach(h => { const b = el('button', '', h.textContent); b.style.paddingLeft = 10 + (h.tagName[1] - min) * 14 + 'px'; b.onclick = () => { nav(false); h.scrollIntoView(); }; box.append(b); });
  spy();
}
function spy() {
  let i = -1; const top = main.getBoundingClientRect().top + 60;
  for (const h of heads) { if (h.getBoundingClientRect().top > top) break; i++; }
  [...$('#toc').children].forEach((b, n) => b.classList.toggle('on', n === Math.max(i, 0)));
}
let tick; main.onscroll = () => { tick ||= requestAnimationFrame(() => { tick = 0; spy(); }); };

function find2() {
  for (const m of art.querySelectorAll('mark.hit')) m.replaceWith(...m.childNodes);
  art.normalize(); marks = []; at = -1;
  const q = query(); $('#hits').hidden = !q; if (!q) return;
  const w = document.createTreeWalker(art, NodeFilter.SHOW_TEXT), nodes = [];
  while (w.nextNode()) if (!w.currentNode.parentElement.closest('.code>button')) nodes.push(w.currentNode);
  for (let n of nodes) for (let i; marks.length < 2000 && (i = n.data.toLowerCase().indexOf(q)) >= 0;) {
    const hit = n.splitText(i); n = hit.splitText(q.length);
    const m = el('mark', 'hit'); hit.replaceWith(m); m.append(hit); marks.push(m);
  }
  step(0);
}
function step(d) {
  marks[at]?.classList.remove('now');
  if (marks.length) { at = d ? (at + d + marks.length) % marks.length : 0; marks[at].classList.add('now'); marks[at].closest('details')?.setAttribute('open', ''); marks[at].scrollIntoView({block: 'center'}); }
  $('#hits span').textContent = marks.length ? `本頁 ${at + 1} / ${marks.length}` : '本頁沒有';
}
let wait; $('#q').oninput = () => { clearTimeout(wait); wait = setTimeout(() => { list(); find2(); }, 180); };
$('#q').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) step(e.shiftKey ? -1 : 1); };
$('#next').onclick = () => step(1); $('#prev').onclick = () => step(-1);

function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch { return new TextDecoder('big5').decode(buf); }
}
function add(list) {
  for (const f of list) { const i = files.findIndex(x => x.path === f.path); f.key = files[i]?.key || crypto.randomUUID(); i < 0 ? files.push(f) : files[i] = f; }
  files.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hant'));
  raw = editing = false; $('#q').value = '';
  const first = list.find(f => /(^|\/)readme\.md$/i.test(f.path)) || list[0];
  cur = keyOf(first); render(); main.scrollTop = 0; nav(false);
  say(`打開了 ${list.length} 個檔案` + (save() ? '' : '。檔案太大，重新整理後要再開一次'));
}
async function take(items) { // [{path, file}]
  items = items.filter(x => !/(^|\/)(node_modules|\.git|\.venv|__pycache__)\//.test(x.path));
  const texts = []; let bad = 0;
  for (const {path, file} of items) {
    if (isPic(path)) { if (pics.has(path)) URL.revokeObjectURL(pics.get(path)); pics.set(path, URL.createObjectURL(file)); }
    else if (isMd(path) || (items.length === 1 && file.size < 5e6)) try { texts.push({path, text: decode(await file.arrayBuffer())}); } catch { bad++; }
  }
  if (texts.length) add(texts); else { say(bad ? '檔案讀取失敗' : '裡面沒有 Markdown 檔'); if (cur) render(); }
}
for (const [btn, inp] of [['#bfile', '#ffile'], ['#bdir', '#fdir']]) {
  $(btn).onclick = () => $(inp).click();
  $(inp).onchange = e => { const l = [...e.target.files].map(f => ({path: f.webkitRelativePath || f.name, file: f})); e.target.value = ''; if (l.length) take(l); };
}
$('#bdir').hidden = !('webkitdirectory' in $('#fdir'));

async function walk(en, out) {
  if (en.isFile) out.push({path: en.fullPath.slice(1), file: await new Promise((r, j) => en.file(r, j))});
  else if (!/^(node_modules|\.git|\.venv)$/.test(en.name)) {
    const rd = en.createReader();
    for (let l; (l = await new Promise((r, j) => rd.readEntries(r, j))).length;) for (const x of l) await walk(x, out);
  }
}
const hasFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', async e => {
  if (!hasFiles(e)) return; e.preventDefault(); document.body.classList.remove('drop');
  const ens = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), out = [];
  try { for (const en of ens) await walk(en, out); take(out); } catch { say('檔案讀取失敗'); }
});

const home = () => { cur = ''; editing = false; nav(false); render(); save(); $('#text').focus(); };
$('#bpaste').onclick = home;
function show() {
  const text = $('#text').value; if (!text.trim()) return say('還沒貼上內容');
  const h = /^#{1,6}\s+(.+)$/m.exec(text)?.[1].replace(/[\\/:*?"<>|#`*\[\]]/g, '').trim().slice(0, 40) || '貼上的文件';
  let p = h + '.md'; for (let i = 2; files.some(f => f.path === p && f.text !== text); i++) p = h + ' ' + i + '.md';
  $('#text').value = ''; add([{path: p, text}]);
}
$('#ok').onclick = show; $('#help').onclick = () => add([{...SAMPLE}]);
$('#text').onpaste = () => { if (!$('#text').value.trim()) setTimeout(() => { if ($('#text').value.trim()) show(); }); };

// ---- 登入、編輯、存檔 ----
async function api(method, path = '', data) {
  let r; try { r = await fetch('/api/docs' + path, {method, headers: data ? {'Content-Type': 'application/json'} : {}, body: data && JSON.stringify(data)}); } catch { throw Error('連不上伺服器，內容還在這個分頁'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) { me = null; $('#login').hidden = false; } throw Object.assign(Error(j.error || '伺服器忙碌中，請再試一次'), {status: r.status, conflict: j.conflict, rev: j.rev}); }
  return j;
}
function login() {
  if (!save() && !confirm('內容太大，登入回來後要重新打開檔案。要繼續嗎？')) { editing = false; return render(); }
  going = true; location.href = 'https://sso.on4g.org/?redirect=' + encodeURIComponent(location.origin + '/');
}
let going = false, busy = false, late;
$('#login').onclick = login;
$('#edit').onclick = () => { editing = true; raw = false; if (!me) return login(); render(); save(); ed.focus(); ed.setSelectionRange(0, 0); ed.scrollTop = 0; };
$('#done').onclick = () => { editing = false; render(); main.scrollTop = 0; save(); };
$('#view').onclick = () => { const p = document.body.classList.toggle('prev'); $('#view').textContent = p ? '原始碼' : '預覽'; };
const mark = () => { const f = now(), b = $('#save'); b.disabled = busy; b.textContent = busy ? '儲存中' : f.id && !f.dirty ? '已儲存' : '儲存'; };
const changed = () => { const f = now(); f.text = ed.value; f.path = $('#name').value; f.dirty = true; mark(); clearTimeout(late); late = setTimeout(() => { if (now() === f) body(); list(); save(); }, 250); };
ed.oninput = $('#name').oninput = changed;
ed.onkeydown = e => { if (e.key === 'Tab' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ed.setRangeText('  ', ed.selectionStart, ed.selectionEnd, 'end'); changed(); } };
async function store() {
  const f = now(); if (!f || !editing || busy) return;
  if (!me) return login();
  if (f.id && !f.dirty) return;
  busy = true; mark(); const sent = {name: f.path, text: f.text};
  const was = f.path;
  try {
    let r;
    try { r = f.id ? await api('PUT', '/' + f.id, {...sent, rev: f.rev}) : await api('POST', '', sent); }
    catch (e) {
      if (e.conflict && confirm('這份文件在別的地方改過了。要用現在這份蓋掉嗎？')) r = await api('PUT', '/' + f.id, {...sent, rev: e.rev});
      else if (e.status === 404 && f.id && confirm('這份文件已經被刪除。要存成新的一份嗎？')) r = await api('POST', '', sent);
      else throw e;
    }
    const on = cur === keyOf(f), same = f.text === sent.text && f.path === was;
    files = files.filter(x => x !== f); cloud = [f, ...cloud.filter(x => x !== f)];
    Object.assign(f, {id: r.id, rev: r.rev, updated: r.updated, dirty: !same}); if (same) f.path = r.name;
    if (on) cur = keyOf(f);
    say('已儲存到我的文件');
  } catch (e) { say(e.status === 401 ? '登入過期了，按「登入」後再存，內容會留著' : e.message); }
  busy = false; if (now() && editing) { if (!now().dirty) $('#name').value = now().path; mark(); } list(); save();
}
$('#save').onclick = store;
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && editing) { e.preventDefault(); store(); } });
addEventListener('beforeunload', e => { if (!going && [...files, ...cloud].some(f => f.dirty)) e.preventDefault(); });
addEventListener('pageshow', () => { going = false; });
$('#menu').onclick = () => nav(!document.body.classList.contains('nav')); $('#shade').onclick = () => nav(false);
addEventListener('keydown', e => { if (e.key === 'Escape') nav(false); });
$('#clear').onclick = () => { if (files.some(f => f.dirty) && !confirm('有還沒儲存的修改，要全部移除嗎？')) return; files = []; for (const u of pics.values()) URL.revokeObjectURL(u); pics.clear(); render(); save(); };
$('#src').onclick = () => { raw = !raw; render(); main.scrollTop = 0; };
$('#copy').onclick = () => copy(now().text);
const size = d => { fs = Math.min(26, Math.max(13, fs + d)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem(KEY + '-fs', fs); } catch {} };
$('#small').onclick = () => size(-1); $('#big').onclick = () => size(1);

async function start() {
  let s; try { s = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
  try { fs = Math.min(26, Math.max(13, +localStorage.getItem(KEY + '-fs') || 17)); } catch {}
  document.documentElement.style.setProperty('--fs', fs + 'px');
  if (s) { files = s.files; cloud = s.drafts; owner = s.owner; cur = s.cur; }
  render();
  try {
    const r = await fetch('/api/me'); if (!r.ok) throw Error('登入服務暫時連不上，還是可以貼上來看');
    me = (await r.json()).user;
    if (me) {
      if (owner !== me) cloud = []; // 換人登入：不顯示上一位的草稿
      owner = me;
      const old = cloud;
      cloud = (await api('GET')).map(d => old.find(o => o.id === d.id) || {path: d.name, ...d});
      for (const o of old) if (!cloud.some(c => c.id === o.id)) cloud.unshift(o);
      // 還沒開始做別的事，才回到剛剛那一份
      if (s?.cur && (cur === s.cur || !cur && !$('#text').value)) {
        if (cloud.some(f => keyOf(f) === s.cur && f.text == null)) await open(s.cur); else cur = s.cur;
        editing = !!s.editing && !!now();
      }
    }
  } catch (e) { say(e.message); }
  $('#login').hidden = !!me; render(); save();
}
start();
}
