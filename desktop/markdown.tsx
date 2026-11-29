import type { ReactNode } from "react";

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const token = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = token.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const chunk = match[0];
    if (chunk.startsWith("`")) parts.push(<code key={key++}>{chunk.slice(1, -1)}</code>);
    else parts.push(<strong key={key++}>{chunk.slice(2, -2)}</strong>);
    last = match.index + chunk.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let key = 0;

  const flushBullets = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key++} className="md-list">
        {bullets.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
      </ul>,
    );
    bullets = [];
  };

  for (const line of lines) {
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      bullets.push(bullet[1]!);
    } else {
      flushBullets();
      if (line.trim()) blocks.push(<p key={key++}>{renderInline(line)}</p>);
    }
  }
  flushBullets();

  if (!blocks.length) return null;
  if (blocks.length === 1 && !text.includes("\n")) return <>{renderInline(text)}</>;
  return <div className="md-body">{blocks}</div>;
}
