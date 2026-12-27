import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MINIMUM_AGE } from '@platewise/core';
import { PRIVACY_POLICY, PRIVACY_SUMMARY, PRIVACY_UPDATED, PROJECT_URL } from '@/features/legal/privacy-policy';

// Git may check the file out with Windows line endings. The words are what counts.
const markdown = readFileSync(resolve(__dirname, '../../../docs/privacy-policy.md'), 'utf8').replaceAll('\r\n', '\n');
/** The file as a reader sees it: headings, paragraphs and lists, each set apart by an empty line. */
const blocks = markdown.split(/\n(?:[ \t]*\n)+/).map((block) => block.trim()).filter(Boolean);

const paragraphs = PRIVACY_POLICY.flatMap((section) => section.paragraphs);
const everyLine = [...PRIVACY_SUMMARY, ...PRIVACY_POLICY.map((section) => section.title), ...paragraphs];

describe('the copy of the privacy notes in docs', () => {
  it('has the date of the notes in the app', () => {
    expect(markdown).toContain(PRIVACY_UPDATED);
  });

  it.each(PRIVACY_POLICY)('has "$title" word for word', ({ title, paragraphs: expected }) => {
    expect(blocks).toContain(`## ${title}`);
    for (const paragraph of expected) expect(blocks).toContain(paragraph);
  });

  it('says nothing more and nothing less than the app, in the same order', () => {
    expect(blocks).toEqual([
      '# Platewise privacy notes',
      `Last updated: ${PRIVACY_UPDATED}`,
      'In short:',
      PRIVACY_SUMMARY.map((point) => `- ${point}`).join('\n'),
      ...PRIVACY_POLICY.flatMap((section) => [`## ${section.title}`, ...section.paragraphs]),
      '---',
      `Project page: <${PROJECT_URL}>`,
      'Platewise gives estimates, not medical advice.',
    ]);
  });
});

describe('the privacy notes', () => {
  it('say when they were last changed, with the month before the day as in the diary', () => {
    expect(PRIVACY_UPDATED).toBe(new Date(PRIVACY_UPDATED).toLocaleDateString('en-US', { dateStyle: 'long' }));
  });

  it('name who receives data, for how long, and how to remove it', () => {
    const text = paragraphs.join('\n');
    expect(text).toContain('Anthropic');
    expect(text).toContain('Open Food Facts');
    expect(text).toContain('30 days');
    expect(text).toMatch(/delete/i);
    expect(text).toContain(`adults aged ${MINIMUM_AGE} and over`);
  });

  it('are in US spelling, like everything else the app says', () => {
    const british = /analys(?:e|ed|es|er|ing)\b|(?:col|fav|behavi)our|licence|metre|litre|(?:organ|recogn|real|summar)is(?:e|ing)|cancelled|labelled|centre|catalogue/i;
    expect(everyLine.filter((line) => british.test(line))).toEqual([]);
  });

  it('are plain text, which the screen and the Markdown copy show alike', () => {
    const markup = /[*_`~#<>[\]|\\]|&#?\w+;|https?:|^(?:[-+]|\d+[.)])\s|^\s|\s$|\s{2}/;
    expect(everyLine.filter((line) => markup.test(line))).toEqual([]);
  });

  it('can be read with numbers hidden', () => {
    expect(everyLine.filter((line) => /calorie|kcal|macro|protein|carb|\bfat\b/i.test(line))).toEqual([]);
  });

  it('give every section its own title and no paragraph twice', () => {
    const titles = PRIVACY_POLICY.map((section) => section.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(paragraphs).size).toBe(paragraphs.length);
    expect(PRIVACY_POLICY.every((section) => section.paragraphs.length > 0)).toBe(true);
  });
});

// Sentences in which it is easy to say more than the code does. Each rule is the reason one of them reads as it does.
describe('what the privacy notes promise', () => {
  const sectionText = (title: string) => PRIVACY_POLICY.find((section) => section.title === title)?.paragraphs.join(' ') ?? '';

  it('speaks of “no tracking” only for Platewise itself', () => {
    // On Android the part that reads barcodes is made by Google and reports to Google how it is used.
    expect(everyLine.filter((line) => /track/i.test(line) && !line.includes('Platewise itself'))).toEqual([]);
    expect(sectionText('No account and no ads')).toContain('ML Kit');
    // The line at the top stands for that section and says no more than its title.
    expect(PRIVACY_SUMMARY).toContain('No account and no ads.');
  });

  it('says that a damaged diary stays on the phone when a new one is started, and what removes it', () => {
    // Its pictures are not in the new diary, so nothing else in the app shows that they are still there.
    const stored = sectionText('What is stored on your phone');
    expect(stored).toContain('The damaged file and the pictures of its meals then stay on your phone until you use “Delete all my data”.');
  });

  it('names everything an iPhone backup takes along with the diary', () => {
    // The unsaved meal, the target, the settings and the body details are rows in the same database file as the meals.
    // A damaged file that was kept is in the same storage of the app.
    const backup = paragraphs.find((paragraph) => paragraph.startsWith('On an iPhone'));
    const parts = [
      'your diary and its pictures',
      'a damaged diary that was kept',
      'a meal you have not saved yet',
      'your target',
      'your settings',
      'your body details',
    ];
    for (const part of parts) expect(backup).toContain(part);
  });

  it('does not call the picture kept with a meal “never sent”', () => {
    // That picture is a copy of the one that went out for analysis. What holds is that it does not go out again.
    const neverSent = sectionText('What is never sent');
    expect(neverSent).not.toMatch(/saved (?:pictures|photos)/i);
    expect(neverSent).toContain('Pictures already in your diary are never sent again.');
  });
});
