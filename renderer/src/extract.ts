const OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid[ \t]*$/i;
const ANY_OPEN = /^ {0,3}(`{3,}|~{3,})/;

/** Extrai o conteúdo de cada bloco ```mermaid, na ordem; blocos não fechados ou vazios são ignorados. */
export function extractMermaidBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  let fence: string | null = null; // delimitador do bloco aberto
  let isMermaid = false;
  let lines: string[] = [];

  for (const line of markdown.split(/\r?\n/)) {
    if (fence === null) {
      const open = ANY_OPEN.exec(line);
      if (open) {
        fence = open[1] as string;
        isMermaid = OPEN.test(line);
        lines = [];
      }
      continue;
    }
    const closer = new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}[ \\t]*$`);
    if (closer.test(line)) {
      const content = lines.join('\n');
      if (isMermaid && content.trim() !== '') blocks.push(content);
      fence = null;
    } else {
      lines.push(line);
    }
  }
  return blocks;
}
