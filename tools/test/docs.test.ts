import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** A document that nobody checks begins to lie the day after. */

const ROOT = join(import.meta.dirname, '../..');
const files = ['README.md', 'README.es.md', ...readdirSync(join(ROOT, 'docs')).filter((name) => name.endsWith('.md')).map((name) => `docs/${name}`)];
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');
const english = files.filter((file) => !file.endsWith('.es.md'));
const spanish = (file: string): string => file.replace(/\.md$/, '.es.md');

describe('the documentation', () => {
  it.each(files)('%s: every link inside the repository goes somewhere', (file) => {
    for (const [, to = ''] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|#)/.test(to)) continue;
      expect(existsSync(join(ROOT, dirname(file), to.replace(/#.*/, ''))), to).toBe(true);
    }
  });

  it.each(english)('%s says the same in both languages', (file) => {
    const [en, es] = [read(file), read(spanish(file))];
    const shape = (text: string): object => ({
      titles: [...text.matchAll(/^#+ /gm)].map(([mark]) => mark),
      rows: text.match(/^\|/gm)?.length ?? 0,
      items: text.match(/^\s*(?:-|\d+\.) /gm)?.length ?? 0,
      code: [...text.matchAll(/```(\w*)\n/g)].map(([, kind]) => kind),
      outside: [...text.matchAll(/\]\((https?:[^)#\s]+)/g)].map(([, to]) => to),
    });
    expect(shape(es)).toEqual(shape(en));
    // The Spanish one sends to the Spanish ones.
    const links = (text: string): string[] => [...text.matchAll(/\]\((?!https?:)((?:docs\/)?[\w-]+(?:\.es)?\.md)/g)].map(([, to = '']) => to);
    const other = file === 'README.md' ? 'README.md' : file.replace('docs/', '');
    for (const to of links(es)) expect(to.endsWith('.es.md') || to === other, to).toBe(true);
    for (const to of links(en)) expect(!to.endsWith('.es.md') || to === spanish(other), to).toBe(true);
  });

  it('names commands that exist', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    for (const file of files) {
      for (const [, name = ''] of read(file).matchAll(/npm run ([\w:]+)/g)) expect(scripts[name], `${file}: npm run ${name}`).toBeDefined();
      for (const [, path = ''] of read(file).matchAll(/node (tools\/[\w./-]+)/g)) expect(existsSync(join(ROOT, path)), path).toBe(true);
    }
  });

  it('names settings that exist', () => {
    const example = read('.env.example');
    for (const file of files) for (const [, name = ''] of read(file).matchAll(/`([A-Z][A-Z_]{4,})(?:=[^`]*)?`/g)) if (!['SIGTERM', 'SIGKILL'].includes(name)) expect(example, `${file}: ${name}`).toContain(`${name}=`);
  });
});
