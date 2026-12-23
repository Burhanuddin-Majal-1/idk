import React from 'react';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches inline code, bold, safe @mentions, or http(s) links
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|(?:^|(?<=[\s(]))@[a-zA-Z0-9_-]+|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="font-mono text-[13px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('@')) {
      const isAll = token.toLowerCase() === '@all';
      nodes.push(
        <span
          key={key}
          className={`font-mono font-medium ${
            isAll
              ? 'text-amber-700 bg-amber-50 px-1 rounded'
              : 'text-blue-700 bg-blue-50 px-1 rounded'
          }`}
        >
          {token}
        </span>
      );
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      nodes.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline underline-offset-2 hover:text-blue-800 break-all"
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MessageContent({ content }: { content: string }) {
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[14.5px] leading-relaxed text-slate-800 break-words">
      {parts.map((part, partIdx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const language = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
          return (
            <div
              key={`code-${partIdx}`}
              className="rounded-lg border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden"
            >
              {language ? (
                <div className="px-3 py-1.5 text-[11px] font-mono text-slate-400 border-b border-slate-800">
                  {language}
                </div>
              ) : null}
              <pre className="p-3 overflow-x-auto text-[12.5px] leading-relaxed font-mono">
                <code>{code.replace(/\n$/, '')}</code>
              </pre>
            </div>
          );
        }

        const lines = part.split('\n');
        return (
          <div key={`txt-${partIdx}`} className="space-y-1">
            {lines.map((line, lineIdx) => {
              if (!line.trim()) {
                return <div key={`sp-${lineIdx}`} className="h-1.5" />;
              }
              if (/^#{1,3}\s+/.test(line)) {
                const heading = line.replace(/^#{1,3}\s+/, '');
                return (
                  <p key={`hd-${lineIdx}`} className="font-semibold text-slate-900 pt-1">
                    {renderInline(heading, `hd-${partIdx}-${lineIdx}`)}
                  </p>
                );
              }
              if (/^[-*]\s+/.test(line)) {
                return (
                  <div key={`li-${lineIdx}`} className="flex gap-2 pl-1">
                    <span className="text-slate-400 select-none" aria-hidden="true">
                      •
                    </span>
                    <span className="flex-1">
                      {renderInline(line.replace(/^[-*]\s+/, ''), `li-${partIdx}-${lineIdx}`)}
                    </span>
                  </div>
                );
              }
              return (
                <p key={`p-${lineIdx}`} className="whitespace-pre-wrap">
                  {renderInline(line, `p-${partIdx}-${lineIdx}`)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
