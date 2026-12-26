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
const kind = /edit supervisor/.test(system)
  ? 'edit'
  : /You pitch videos/.test(system)
    ? 'pitch'
    : /the last reader/.test(system)
      ? 'check'
      : /topic scout/.test(system)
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
if (kind === 'edit')
  reply({
    summary: 'Scene 2 is reworded.',
    ops: [
      {
        op: 'rewrite',
        id: 's02',
        lines: [{ speaker: 'narrator', text: 'Robots invent about half of all birthdays.' }],
        claims: [{ text: 'Half of all birthdays are invented.', kind: 'general-knowledge' }],
        direction: 'A robot throws darts.',
      },
    ],
  });
if (kind === 'pitch')
  reply({
    angles: ['myth', 'why', 'mystery'].map((approach) => ({
      approach,
      angle: `The ${approach} angle.`,
      question: `What does ${approach} answer?`,
    })),
    best: 1,
    titles: [
      'Why Robots Bluff',
      'The Confident Robot',
      'Is ChatGPT Guessing?',
      'A Birthday Nobody Knows',
      'Sure and Wrong',
    ],
    why: 'Everyone has seen it.',
  });
if (kind === 'check')
  reply({
    checks: Array.from({ length: 9 }, (_, i) => ({ n: i + 1, ok: ![2, 5, 7].includes(i + 1), note: `note ${i + 1}` })),
    fixes: [
      {
        n: 5,
        scene: 2,
        lines: [
          { speaker: 'narrator', text: 'It names a birthday it has never seen, and it sounds completely sure of it.' },
        ],
        claims: [{ text: 'A birthday is guessed.', kind: 'verified', fact: 'F1' }],
      },
      {
        n: 7,
        scene: 3,
        lines: [{ speaker: 'narrator', text: 'Stay tuned. As a doctor, let me explain.' }],
        claims: [],
      },
    ],
  });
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
    shorts: /cut two Shorts/.test(prompt)
      ? [1, 2].map((n) => ({ title: `Short ${n}`, hook: 'It guesses.', script: 'It guesses. Then it smiles.' }))
      : [],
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
    scenes: sample.scenes.map(({ purpose, lines, visual, claims }, i) => ({
      purpose,
      lines: i
        ? lines
        : [{ ...lines[0], text: 'ChatGPT can be completely wrong in the same calm voice.', punch: 'completely wrong' }],
      visual,
      claims,
    })),
  });
if (kind === 'scenes') {
  const ids = prompt.match(/Direct these scenes: (.*)/)[1].split(', ');
  reply({ scenes: sample.scenes.filter((s) => ids.includes(s.id)) });
}
