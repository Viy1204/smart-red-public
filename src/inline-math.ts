export type InlineMathToken =
  | { type: 'text'; value: string; start: number; end: number }
  | { type: 'code'; value: string; start: number; end: number }
  | { type: 'math'; value: string; raw: string; start: number; end: number };

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && /\s/.test(ch);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && /[0-9]/.test(ch);
}

export function tokenizeInlineMath(text: string): InlineMathToken[] {
  const tokens: InlineMathToken[] = [];
  let textStart = 0;
  let i = 0;

  const flushText = (end: number) => {
    if (end > textStart) {
      tokens.push({
        type: 'text',
        value: text.slice(textStart, end),
        start: textStart,
        end,
      });
    }
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }

    if (ch === '`') {
      let tickCount = 0;
      while (i + tickCount < text.length && text[i + tickCount] === '`') {
        tickCount++;
      }
      const delimiter = '`'.repeat(tickCount);
      const closeIndex = text.indexOf(delimiter, i + tickCount);
      if (closeIndex !== -1) {
        flushText(i);
        const end = closeIndex + tickCount;
        tokens.push({
          type: 'code',
          value: text.slice(i, end),
          start: i,
          end,
        });
        i = end;
        textStart = end;
        continue;
      }
      i += tickCount;
      continue;
    }

    if (ch === '$') {
      if (text[i + 1] === '$') {
        let run = 2;
        while (text[i + run] === '$') run++;
        i += run;
        continue;
      }

      const afterOpen = text[i + 1];
      if (!afterOpen || isWhitespace(afterOpen) || afterOpen === '\n' || afterOpen === '\r') {
        i += 1;
        continue;
      }

      let j = i + 1;
      let closePos = -1;
      while (j < text.length) {
        const cur = text[j];
        if (cur === '\n' || cur === '\r' || cur === '`') {
          break;
        }
        if (cur === '\\' && j + 1 < text.length) {
          j += 2;
          continue;
        }
        if (cur === '$') {
          const beforeClose = text[j - 1];
          const afterClose = text[j + 1];
          if (
            j > i + 1 &&
            !isWhitespace(beforeClose) &&
            !isDigit(afterClose) &&
            afterClose !== '$'
          ) {
            closePos = j;
            break;
          }
          break;
        }
        j += 1;
      }

      if (closePos !== -1) {
        const expr = text.slice(i + 1, closePos);
        if (expr.trim().length > 0) {
          flushText(i);
          const end = closePos + 1;
          tokens.push({
            type: 'math',
            value: expr,
            raw: text.slice(i, end),
            start: i,
            end,
          });
          i = end;
          textStart = end;
          continue;
        }
      }
    }

    i += 1;
  }

  flushText(text.length);
  return tokens;
}

export function extractInlineMathExpressions(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of tokenizeInlineMath(text)) {
    if (token.type === 'math' && !seen.has(token.value)) {
      seen.add(token.value);
      result.push(token.value);
    }
  }
  return result;
}

export function inlineMathSpanRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const token of tokenizeInlineMath(text)) {
    if (token.type === 'math') {
      ranges.push([token.start, token.end]);
    }
  }
  return ranges;
}

export function unescapeDollarSigns(text: string): string {
  return text.replace(/\\\$/g, '$');
}
