import React, { useMemo } from 'react';
import { parseEducationMarkdown, type EducationInline } from '../../shared/education/markdown.ts';

function renderInline(tokens: EducationInline[]): React.ReactNode {
  return tokens.map((token, index) => {
    if (token.kind === 'strong') {
      return <strong key={index} className="font-semibold text-[#101D30]">{renderInline(token.children)}</strong>;
    }
    if (token.kind === 'link') {
      return (
        <a key={index} href={token.href} className="text-[#365B78] underline underline-offset-2 break-words hover:text-[#101D30]">
          {token.text}
        </a>
      );
    }
    return <React.Fragment key={index}>{token.text}</React.Fragment>;
  });
}

export function SafeArticleBody({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => parseEducationMarkdown(markdown), [markdown]);
  return (
    <div className="space-y-5 text-[15px] leading-relaxed text-[#334155]">
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return block.level === 3 ? (
            <h3 key={index} className="font-serif text-xl font-medium text-[#101D30] pt-3">{renderInline(block.content)}</h3>
          ) : (
            <h2 key={index} className="font-serif text-2xl font-medium text-[#101D30] pt-4 border-t border-[#E2DDD3]">{renderInline(block.content)}</h2>
          );
        }
        if (block.kind === 'list') {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={index} className={block.ordered
              ? 'space-y-2.5 pl-5 list-decimal marker:text-[#365B78] marker:font-mono marker:text-xs'
              : 'space-y-2.5 pl-5 list-disc marker:text-[#365B78]'}>
              {block.items.map((item, i) => <li key={i}>{renderInline(item)}</li>)}
            </List>
          );
        }
        return <p key={index}>{renderInline(block.content)}</p>;
      })}
    </div>
  );
}
