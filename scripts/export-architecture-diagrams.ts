import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';

/**
 * Renders every Mermaid diagram embedded in docs/architecture/*.md to a
 * standalone PNG (>=1920x1080, per the spec's literal Draw.io-export
 * requirement for /docs/architecture/system-architecture.png) via
 * @mermaid-js/mermaid-cli, and inserts an image reference right after each
 * source block so the rendered artifact and the diagram-as-code both stay
 * visible in the same file. Run via `npm run docs:diagrams`.
 */
interface DiagramTarget {
  mdPath: string;
  /** Slug used for the PNG filename. A file with one diagram uses its own base name; a file with several (sequence-diagrams.md) derives one per preceding "## Heading". */
  pngNameFor: (headingBeforeBlock: string | null, blockIndex: number) => string;
}

const TARGETS: DiagramTarget[] = [
  { mdPath: 'docs/architecture/system-architecture.md', pngNameFor: () => 'system-architecture' },
  { mdPath: 'docs/architecture/er-diagram.md', pngNameFor: () => 'er-diagram' },
  {
    mdPath: 'docs/architecture/state-machine-diagram.md',
    pngNameFor: () => 'state-machine-diagram',
  },
  {
    mdPath: 'docs/architecture/sequence-diagrams.md',
    pngNameFor: (heading, index) =>
      `sequence-${(heading ?? `diagram-${index}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')}`,
  },
];

function renderMermaidToPng(mermaidSource: string, outPngPath: string, workDir: string): void {
  const inputPath = join(workDir, 'diagram.mmd');
  writeFileSync(inputPath, mermaidSource);
  // This mermaid-cli version has no direct --width/--height flags — only a
  // puppeteer --scale multiplier. Scale 3 comfortably clears the spec's
  // 1920x1080 minimum for every diagram in this repo (verified per-file
  // after rendering); bump it further here if a future diagram is smaller.
  execFileSync('npx', ['mmdc', '-i', inputPath, '-o', outPngPath, '-b', 'white', '-s', '3'], {
    stdio: 'inherit',
  });
}

function processFile(target: DiagramTarget): void {
  const original = readFileSync(target.mdPath, 'utf-8');
  const lines = original.split('\n');
  const workDir = mkdtempSync(join(tmpdir(), 'diagrams-'));

  let lastHeading: string | null = null;
  let blockIndex = 0;
  const output: string[] = [];
  let i = 0;

  try {
    while (i < lines.length) {
      const line = lines[i];
      const headingMatch = /^##\s+(.+)$/.exec(line);
      if (headingMatch) {
        lastHeading = headingMatch[1];
      }

      output.push(line);

      if (line.trim() === '```mermaid') {
        const blockLines: string[] = [];
        i += 1;
        while (i < lines.length && lines[i].trim() !== '```') {
          blockLines.push(lines[i]);
          output.push(lines[i]);
          i += 1;
        }
        output.push(lines[i]); // closing ```
        const pngName = target.pngNameFor(lastHeading, blockIndex);
        const pngPath = join('docs/architecture', `${pngName}.png`);
        console.log(`Rendering ${target.mdPath} block ${blockIndex} -> ${pngPath}`);
        renderMermaidToPng(blockLines.join('\n'), pngPath, workDir);

        const imageLine = `![${lastHeading ?? pngName}](./${pngName}.png)`;
        const alreadyPresent = lines[i + 1] === imageLine || lines[i + 2] === imageLine;
        if (!alreadyPresent) {
          output.push('', imageLine);
        }
        blockIndex += 1;
      }

      i += 1;
    }

    writeFileSync(target.mdPath, output.join('\n'));
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function main(): void {
  for (const target of TARGETS) {
    processFile(target);
  }
  console.log('Architecture diagrams rendered.');
}

main();
