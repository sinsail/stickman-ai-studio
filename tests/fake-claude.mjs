/** Stands in for Claude Code in tests: same arguments, same output format, canned answers from the sample video. */
import fs from 'node:fs';

if (process.argv.includes('--version')) {
  console.log('0.0.0 (fake)');
  process.exit(0);
}
const flag = (name) => process.argv[process.argv.indexOf(name) + 1],
  sample = JSON.parse(fs.readFileSync(new URL('../templates/sample.json', import.meta.url), 'utf8')),
  system = fs.readFileSync(flag('--system-prompt-file'), 'utf8'),
  prompt = fs.readFileSync(0, 'utf8'),
  control = process.env.FAKE_CLAUDE_DIR;
const reply = (value) => console.log(JSON.stringify({ is_error: false, result: JSON.stringify(value) }));
const kind = /topic scout/.test(system)
  ? 'ideas'
  : /ghostwriter/.test(system)
    ? 'voice'
    : /titles, descriptions and tags/.test(system)
      ? 'packaging'
      : /research lead/.test(system)
        ? 'research'
        : /Direct these scenes/.test(prompt)
          ? 'scenes'
          : /Design 3 thumbnails/.test(prompt)
            ? 'thumbnails'
            : 'script';
fs.writeFileSync(`${control}/last-${kind}.txt`, `${system}\n=====\n${prompt}`);
fs.appendFileSync(`${control}/calls.txt`, `${kind}\n`);
if (fs.existsSync(`${control}/hang-${kind}`)) await new Promise((r) => setTimeout(r, 60_000));
if (fs.existsSync(`${control}/fail-${kind}`)) {
  console.log(JSON.stringify({ is_error: true, result: 'usage limit reached' }));
  process.exit(1);
}
if (kind === 'packaging')
  reply({
    titles: [
      'Why ChatGPT Sounds Right When It Is Wrong',
      'ChatGPT Is Guessing. Here Is Why',
      'The Robot That Never Says It Is Unsure',
    ],
    description: 'Why does ChatGPT sound sure when it is wrong?\nA robot guesses a birthday.',
    tags: ['chatgpt', 'ChatGPT', 'why chatgpt is wrong', '#ai'],
    hashtags: ['#ChatGPT', 'AI explained', 'ai', 'four'],
  });
if (kind === 'voice')
  reply({
    summary: 'Grumpy and exact.',
    traits: ['short sentences', 'complains first', 'ends on a fact', 'no adverbs'],
    lines: ['I have never trusted a duck.', 'This line was made up by the model.'],
  });
if (kind === 'ideas')
  reply({
    ideas: ['One', 'Two', 'Three'].map((n) => ({
      topic: `${n} thing`,
      angle: 'a duck',
      why: 'many searches',
      timing: n === 'One' ? 'now' : 'whenever',
      evidence: [
        { title: 'ok', url: 'https://good.test/a' },
        { url: 'https://gone.test/a' },
        { url: 'javascript:alert(1)' },
      ],
    })),
  });
if (kind === 'research') reply(sample.research);
if (kind === 'thumbnails') reply({ thumbnails: sample.thumbnails });
if (kind === 'script')
  reply({
    ...sample.script,
    scenes: sample.scenes.map(({ purpose, lines, visual, claims }) => ({ purpose, lines, visual, claims })),
  });
if (kind === 'scenes') {
  const ids = prompt.match(/Direct these scenes: (.*)/)[1].split(', ');
  reply({ scenes: sample.scenes.filter((s) => ids.includes(s.id)) });
}
