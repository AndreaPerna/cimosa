'use strict';
// Reading helpers shared by preview.js and map.js.
const BULLET = /^\s*[-*+] (.*)$/;
const FENCE = /^(\s*)(`{3,}|~{3,})/;

const toLines = (source) => source.replace(/^\uFEFF/, '').split(/\r?\n/);
const closesFence = (line, marker) => line.trim().startsWith(marker) && line.trim().replaceAll(marker[0], '') === '';

// Lines of Markdown to paragraphs ({ text }), lists ({ items }) and code blocks ({ code }). Line breaks are kept.
function toBlocks(lines) {
  const blocks = [];
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    const bullet = BULLET.exec(line);
    if (fence) {
      const [, indent, marker] = fence;
      const code = [];
      while (++i < lines.length && !closesFence(lines[i], marker)) code.push(lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
      blocks.push({ code: code.join('\n') });
      open = null;
    } else if (line.trim() === '') {
      open = null;
    } else if (bullet) {
      if (!open?.items) blocks.push((open = { items: [] }));
      open.items.push(bullet[1].trim());
    } else if (open?.items) {
      open.items.push(`${open.items.pop()}\n${line.trim()}`);
    } else if (open) {
      open.text += `\n${line.trim()}`;
    } else {
      blocks.push((open = { text: line.trim() }));
    }
  }
  return blocks;
}

module.exports = { FENCE, toLines, closesFence, toBlocks };
