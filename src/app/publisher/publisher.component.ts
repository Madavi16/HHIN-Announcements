import { Component, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-publisher',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './publisher.component.html',
  styleUrls: ['./publisher.component.css']
})
export class PublisherComponent {
  @ViewChild('editor', { static: false }) editor!: ElementRef<HTMLDivElement>;

  // Header (plain text)
  headerText = 'HHIN+ Announcements';

  // Date selector for red, centered "Posted ..." under the Body title
  postedDate = '';
  prefixPosted = true;

  // Working HTML used for Preview/Send (kept separate to avoid caret jumps)
  rawHtml = '';
  previewMode = false;

  // NEW: generated snippet you can store/email
  generatedHtml = '';
  includeHeaderInSnippet = true;

  /* ================= Toolbar (custom; no plugins) ================= */

  format(cmd: 'bold' | 'italic' | 'underline') { document.execCommand(cmd, false); }
  formatList(type: 'ul' | 'ol') { document.execCommand(type === 'ul' ? 'insertUnorderedList' : 'insertOrderedList', false); }
  align(pos: 'left' | 'center' | 'right') {
    const cmd = `justify${pos[0].toUpperCase()}${pos.slice(1)}`;
    (document as any).execCommand(cmd, false);
  }
  applyHeading(block: 'h1' | 'h2' | 'h3' = 'h2') { document.execCommand('formatBlock', false, block); }
  makeLink() {
    const url = prompt('Enter URL (https://example.com or mailto:someone@org.com):'); if (!url) return;
    document.execCommand('createLink', false, url);
  }

  applyTextColor(color: string) { this.wrapSelectionWithStyle({ color }); }
  applyHighlightColor(color: string) { this.wrapSelectionWithStyle({ backgroundColor: color }); }
  setFontFamily(family: string) { if (family) this.wrapSelectionWithStyle({ fontFamily: family }); }
  setFontSizePx(sizePx: string) {
    const n = parseInt(sizePx, 10); if (n) this.wrapSelectionWithStyle({ fontSize: `${n}px` });
  }

  /** Green subsection heading (like your screenshot) */
  applySectionHeading() { this.wrapSelectionWithTagAndClass('h3', 'section-heading'); }

  private wrapSelectionWithStyle(styleMap: Partial<CSSStyleDeclaration>) {
    const sel = window.getSelection(); if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0); if (range.collapsed) return;

    const span = document.createElement('span');
    Object.entries(styleMap).forEach(([k, v]) => v && ((span.style as any)[k] = v));
    try { range.surroundContents(span); }
    catch {
      const content = range.extractContents(); span.appendChild(content); range.insertNode(span);
      sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(span); r.collapse(false); sel.addRange(r);
    }
  }
  private wrapSelectionWithTagAndClass(tag: string, className: string) {
    const sel = window.getSelection(); if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0); if (range.collapsed) return;
    const el = document.createElement(tag); el.className = className; el.appendChild(range.extractContents()); range.insertNode(el);
    sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); sel.addRange(r);
  }

  insertTable() {
    const rows = parseInt(prompt('Rows?', '2') || '2', 10);
    const cols = parseInt(prompt('Columns?', '2') || '2', 10);
    if (!rows || !cols) return;
    let html = '<table><tbody>';
    for (let r = 0; r < rows; r++) { html += '<tr>'; for (let c = 0; c < cols; c++) html += '<td>&nbsp;</td>'; html += '</tr>'; }
    html += '</tbody></table>'; this.insertAtCaret(html);
  }

  clearInline() {
    const sel = window.getSelection(); if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0); const frag = range.cloneContents();
    const temp = document.createElement('div'); temp.appendChild(frag);
    temp.querySelectorAll<HTMLElement>('[style],[class]').forEach(el => { el.removeAttribute('style'); el.removeAttribute('class'); });
    range.deleteContents(); range.insertNode(temp);

    sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(temp); r.collapse(false); sel.addRange(r);
    const parent = temp.parentNode; if (parent) { while (temp.firstChild) parent.insertBefore(temp.firstChild, temp); parent.removeChild(temp); }
  }

  /* ================= Paste pipeline (caret-safe) ================= */
  onPaste(evt: ClipboardEvent, editorEl: HTMLElement) {
    evt.preventDefault(); editorEl.focus();

    const cb = evt.clipboardData; const html = cb?.getData('text/html') ?? ''; const text = cb?.getData('text/plain') ?? '';
    let incoming = html || this.escapeText(text);

    incoming = this.normalizeWord(incoming);   // keep structure (esp. tables), drop MSO artifacts
    incoming = this.linkify(incoming);         // auto-link bare URLs
    let clean = this.whitelistHtml(incoming);  // allow only safe tags/attrs/styles

    // First paste only → mark Body title (red + centered via CSS)
    const hasTitle = editorEl.querySelector('.body-title');
    if (!hasTitle) {
      const wrap = document.createElement('div'); wrap.innerHTML = clean;
      const first = wrap.querySelector('h1, h2, h3, p, div, table') as HTMLElement | null;
      if (first) first.classList.add('body-title');
      clean = wrap.innerHTML;
    }
    this.insertAtCaret(clean);
  }

  /* ================= Preview / Back / Send ================= */
  enterPreview() {
    let html = this.editor.nativeElement.innerHTML;
    if (this.postedDate) html = this.injectOrUpdatePostedDate(html, this.postedDate, this.prefixPosted);
    this.rawHtml = html; this.previewMode = true;
  }
  backToEdit() { this.previewMode = false; }
  send() {
    let html = this.editor.nativeElement.innerHTML;
    if (this.postedDate) html = this.injectOrUpdatePostedDate(html, this.postedDate, this.prefixPosted);
    this.rawHtml = html;
    const payload = { headerText: this.headerText.trim(), bodyHtml: this.sanitizedHtml() };
    console.log('SEND payload:', payload);
    alert('✅ Prepared. Check console. Wire this to your API later.');
  }

  /* ================= NEW: Generate portable HTML snippet ================= */
  generateHtml() {
    // 1) Read current editor DOM and ensure posted date under title
    let bodyHtml = this.editor.nativeElement.innerHTML;
    if (this.postedDate) bodyHtml = this.injectOrUpdatePostedDate(bodyHtml, this.postedDate, this.prefixPosted);

    // 2) Sanitize/whitelist (defense-in-depth)
    const safeBody = this.whitelistHtml(bodyHtml);

    // 3) Build a portable snippet (with tiny embedded style so it renders same in email/DB)
    const style = `
<style>
  .announcement-body a{color:#0b5cbf;text-decoration:underline;}
  .announcement-body .body-title{color:#d32f2f;text-align:center;font-weight:800;font-size:1.8rem;margin:0 0 .35rem 0;}
  .announcement-body .body-date{color:#d32f2f;text-align:center;font-weight:600;font-size:.95rem;margin:0 0 1rem 0;}
  .announcement-body table{width:100%;border-collapse:collapse;}
  .announcement-body th,.announcement-body td{border:1px solid #cfd8cf;padding:8px;text-align:left;vertical-align:top;}
  .announcement-body thead th{background:#eef5ee;font-weight:700;}
  .announcement-body p{margin:0 0 .6rem 0;} .announcement-body ul,.announcement-body ol{margin:.6rem 0 .6rem 1.25rem;}
  .section-heading{color:#0b5e3c;font-weight:700;margin:1rem 0 .25rem;}
</style>`.trim();

    const headerPart = this.includeHeaderInSnippet && this.headerText.trim()
      ? `<h1><b>${this.escapeText(this.headerText.trim())}</b></h1>`
      : '';

    const snippet = `<!-- HHIN+ Announcement snippet -->
${style}
<div class="announcement-body">
${headerPart}
${safeBody}
</div>`.trim();

    this.generatedHtml = snippet;
  }

  async copyHtml() {
    try { await navigator.clipboard.writeText(this.generatedHtml); alert('✅ HTML copied to clipboard'); }
    catch { alert('❌ Could not copy. Please select the text and copy manually.'); }
  }

  downloadHtml() {
    const blob = new Blob([this.generatedHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'announcement.html'; a.click();
    URL.revokeObjectURL(url);
  }

  /* ================= Helpers (escape, normalize, linkify, whitelist) ================= */

  /** Final HTML for Preview/Send (still sanitized defensively) */
  sanitizedHtml(): string { return this.whitelistHtml(this.rawHtml); }

  /** Add or update the .body-date line directly under .body-title */
  private injectOrUpdatePostedDate(html: string, ymd: string, prefix = true): string {
    const wrap = document.createElement('div'); wrap.innerHTML = html;
    const title = wrap.querySelector('.body-title') as HTMLElement | null; if (!title) return html;
    const formatted = this.formatDate(ymd, prefix);
    let dateEl = title.nextElementSibling as HTMLElement | null;

    if (dateEl && dateEl.classList.contains('body-date')) dateEl.textContent = formatted;
    else {
      const p = document.createElement('p'); p.className = 'body-date'; p.textContent = formatted;
      if (title.nextSibling) title.parentElement!.insertBefore(p, title.nextSibling);
      else title.parentElement!.appendChild(p);
    }
    return wrap.innerHTML;
  }

  private formatDate(ymd: string, prefix = true): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const s = dt.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    return prefix ? `Posted ${s}` : s;
  }

  private escapeText(s: string) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  private normalizeWord(input: string): string {
    if (!input) return '';
    let out = input
      .replace(/<!--\s*\[if[^]*?\[endif\]\s*-->/gi, '')
      .replace(/<\/?o:[^>]*>/gi, '')
      .replace(/<\/?w:[^>]*>/gi, '')
      .replace(/<xml[^>]*>[^]*?<\/xml>/gi, '');
    out = out.replace(/\sclass="?Mso[^"]*"?/gi, '');
    out = out.replace(/\sstyle="[^"]*mso-[^"]*"/gi, s => s.replace(/mso-[^;"}]*(;)?/gi, '').replace(/style="\s*"/gi, ''));
    out = out.replace(/<span[^>]*style="[^"]*font-weight\s*:\s*bold;?[^"]*">/gi, '<span style="font-weight:bold;">');
    out = out.replace(/<span[^>]*style="[^"]*font-style\s*:\s*italic;?[^"]*">/gi, '<span style="font-style:italic;">');
    out = out.replace(/<span[^>]*style="[^"]*text-decoration\s*:\s*underline;?[^"]*">/gi, '<span style="text-decoration:underline;">');
    out = out.replace(/<span(?:\s+style="\s*")?>\s*<\/span>/gi, '');
    out = out.replace(/<p[^>]*>\s*<\/p>/gi, '');
    return out;
  }

  private linkify(html: string): string {
    if (!html) return html;
    html = html.replace(/(^|[\s>])((https?:\/\/[^\s<]+))/gi, (m, p1, url) => `${p1}${url}${url}</a>`);
    html = html.replace(/(^|[\s>])((www\.[^\s<]+))/gi, (m, p1, host) => `${p1}https://${host}${host}</a>`);
    return html;
  }

  /** Small whitelist (keeps headings, paragraphs, lists, links, spans with safe styles, and full TABLE structure) */
  private whitelistHtml(input: string): string {
    const allowedTags = new Set([
      'a', 'b', 'strong', 'i', 'em', 'u', 'p', 'br', 'ul', 'ol', 'li',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div',
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'col', 'colgroup', 'caption',
      'font'
    ]);
    const allowedAttrs = new Set([
      'href', 'target', 'rel', 'style', 'class',
      'border', 'cellpadding', 'cellspacing', 'rowspan', 'colspan', 'scope',
      'align', 'valign', 'width', 'height', 'id', 'headers', 'abbr',
      'color', 'face', 'size'
    ]);

    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
    const root = doc.body.firstElementChild as HTMLElement;

    const walk = (node: Element) => {
      Array.from(node.children).forEach((child) => {
        const tag = child.tagName.toLowerCase();

        if (['script', 'iframe', 'object', 'embed', 'style'].includes(tag)) { child.remove(); return; }

        if (!allowedTags.has(tag)) {
          const parent = child.parentElement!; while (child.firstChild) parent.insertBefore(child.firstChild, child);
          parent.removeChild(child); return;
        }

        Array.from(child.attributes).forEach((attr) => {
          const name = attr.name.toLowerCase(); const val = attr.value;

          if (name === 'href') { if (!/^(https?:|mailto:)/i.test(val)) child.removeAttribute(attr.name); return; }

          if (name === 'style') {
            const safe = val
              .split(';').map(s => s.trim())
              .filter(s =>
                /^font-weight\s*:\s*bold$/i.test(s) ||
                /^font-style\s*:\s*italic$/i.test(s) ||
                /^text-decoration\s*:\s*underline$/i.test(s) ||
                /^text-align\s*:\s*(left|center|right)$/i.test(s) ||
                /^color\s*:\s*[^;]+$/i.test(s) ||
                /^background-color\s*:\s*[^;]+$/i.test(s) ||
                /^font-family\s*:\s*[^;]+$/i.test(s) ||
                /^font-size\s*:\s*[^;]+$/i.test(s)
              ).join('; ');
            if (safe) child.setAttribute('style', safe); else child.removeAttribute('style');
            return;
          }

          if (!allowedAttrs.has(name)) child.removeAttribute(attr.name);
        });

        walk(child);
      });
    };
    walk(root);
    return root.innerHTML;
  }

  private insertAtCaret(html: string) {
    const sel = window.getSelection(); if (!sel || !sel.rangeCount) { document.execCommand('insertHTML', false, html); return; }
    const range = sel.getRangeAt(0); range.deleteContents();
    const temp = document.createElement('div'); temp.innerHTML = html;
    const frag = document.createDocumentFragment(); let n: ChildNode | null, last: ChildNode | null = null;
    while ((n = temp.firstChild)) last = frag.appendChild(n);
    range.insertNode(frag);
    if (last) { const r = range.cloneRange(); r.setStartAfter(last); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
  }
}
