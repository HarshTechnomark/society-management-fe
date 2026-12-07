import { Fragment, type ReactNode } from 'react';
import { cx } from '@/components/ui/cx';

/**
 * Minutes text (module 22, browser test bug 4): the sanitised Markdown subset the minutes editor promises (headings `#`–`###`,
 * `-` / `*` / `1.` lists, `**bold**`, `*italics*` / `_italics_`). Renders React elements only, never raw HTML, so any markup in the
 * text is shown as text.
 */
export function MinutesText({ text, className }: { text: string; className?: string }) {
  return <div className={cx('flex flex-col gap-2 text-[14px]', className)}>{blocksOf(text)}</div>;
}

type Block =
  | { k: 'h'; level: 1 | 2 | 3; text: string }
  | { k: 'ul' | 'ol'; items: string[] }
  | { k: 'p'; lines: string[] };

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseMinutes(text: string): Block[] {
  const out: Block[] = [];
  const push = (b: Block) => out.push(b);
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const last = out[out.length - 1];
    if (!line.trim()) {
      if (last?.k === 'p' && last.lines.length) push({ k: 'p', lines: [] });
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      push({ k: 'h', level: Math.min(h[1]!.length, 3) as 1 | 2 | 3, text: h[2]!.replace(/\s+#+\s*$/, '') });
      continue;
    }
    const b = BULLET.exec(line);
    const o = b ? null : NUMBERED.exec(line);
    if (b || o) {
      const kind = b ? 'ul' : 'ol';
      const item = (b ?? o)![1]!;
      if (last?.k === kind) last.items.push(item);
      else push({ k: kind, items: [item] });
      continue;
    }
    if (last?.k === 'p') last.lines.push(line.trim());
    else push({ k: 'p', lines: [line.trim()] });
  }
  return out.filter(b => b.k !== 'p' || b.lines.length > 0);
}

/** `**bold**`, `__bold__`, `*italics*`, `_italics_`; everything else stays plain text. */
export function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)(?!\s)(.+?)(?<!\s)\3/g;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > at) nodes.push(text.slice(at, m.index));
    if (m[2] !== undefined) nodes.push(<strong key={m.index}>{inline(m[2])}</strong>);
    else nodes.push(<em key={m.index}>{inline(m[4]!)}</em>);
    at = m.index + m[0].length;
  }
  if (at < text.length) nodes.push(text.slice(at));
  return nodes;
}

const H_CLASS = {
  1: 'text-[18px] font-bold',
  2: 'mt-2 text-[16px] font-bold',
  3: 'mt-1 text-[14.5px] font-semibold',
};

function blocksOf(text: string): ReactNode {
  return parseMinutes(text).map((b, i) => {
    if (b.k === 'h') {
      const Tag = (['h3', 'h4', 'h5'] as const)[b.level - 1]!;
      return (
        <Tag key={i} className={H_CLASS[b.level]}>
          {inline(b.text)}
        </Tag>
      );
    }
    if (b.k === 'p')
      return (
        <p key={i}>
          {b.lines.map((l, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(l)}
            </Fragment>
          ))}
        </p>
      );
    const List = b.k;
    return (
      <List key={i} className={cx('flex flex-col gap-0.5 pl-5', b.k === 'ul' ? 'list-disc' : 'list-decimal')}>
        {b.items.map((it, j) => (
          <li key={j}>{inline(it)}</li>
        ))}
      </List>
    );
  });
}
