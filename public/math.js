'use strict';
// LaTeX 公式：$…$、$$…$$、\(…\)、獨立一行的 \[…\]、```math。只產生占位元素，畫面由 KaTeX 用 DOM 畫（CSP 不准 inline style）
{
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
  const html = (tag, t) => `<${tag} class="math" data-tex="${esc(t.tex)}" data-raw="${esc(t.raw)}"${t.big ? ' data-big="1"' : ''}></${tag}>`;
  const TEXT = '((?:(?!\\n[ \\t]*\\n)[\\s\\S])+?)';
  const BLOCK = [new RegExp('^ {0,3}\\$\\$\\s*' + TEXT + '\\s*\\$\\$[ \\t]*(?:\\n|$)'), new RegExp('^ {0,3}\\\\\\[\\s*' + TEXT + '\\s*\\\\\\][ \\t]*(?:\\n|$)'), /^ {0,3}```math[ \t]*\n([\s\S]+?)\n {0,3}```[ \t]*(?:\n|$)/];
  // 錢字號：開頭後面、結尾前面不能是空白，結尾後面不能是數字，所以「$5 和 $10」不會變公式
  const INLINE = [[/^\$\$(?!\$)((?:[^$\\]|\\[\s\S])+?)\$\$/, true], [/^\$(?![\s$])((?:[^$\\]|\\[\s\S])*?[^\s$\\]|(?:[^$\\]|\\[\s\S])*?\\[^\s])\$(?![\d$])/, false], [/^\\\(((?:(?!\\\))[\s\S])+?)\\\)/, false]];
  marked.use({extensions: [
    {name: 'mathBlock', level: 'block', start: s => { const m = /(?:^|\n) {0,3}(?:\$\$|\\\[|```math)/.exec(s); return m ? m.index + (s[m.index] === '\n' ? 1 : 0) : undefined; },
      tokenizer(src) { for (const r of BLOCK) { const m = r.exec(src); if (m) return {type: 'mathBlock', raw: m[0], tex: m[1].trim(), big: true}; } }, renderer: t => html('div', t)},
    {name: 'math', level: 'inline', start: s => { const i = s.search(/\$|\\\(/); return i < 0 ? undefined : i; },
      tokenizer(src) { for (const [r, big] of INLINE) { const m = r.exec(src); if (m) return {type: 'math', raw: m[0], tex: m[1].trim(), big}; } }, renderer: t => html('span', t)},
  ]});
}
const drawMath = e => {
  e.contentEditable = 'false';
  try { katex.render(e.dataset.tex, e, {displayMode: !!e.dataset.big, throwOnError: false, errorColor: 'var(--red)', strict: false, trust: false, maxExpand: 300, maxSize: 40}); }
  catch { e.textContent = e.dataset.raw; }
};
