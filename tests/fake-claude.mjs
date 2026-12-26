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
const kind = /research lead/.test(system)
  ? 'research'
  : /Direct these scenes/.test(prompt)
    ? 'scenes'
    : /Design 3 thumbnails/.test(prompt)
      ? 'thumbnails'
      : 'script';
fs.appendFileSync(`${control}/calls.txt`, `${kind}\n`);
if (fs.existsSync(`${control}/hang-${kind}`)) await new Promise((r) => setTimeout(r, 60_000));
if (fs.existsSync(`${control}/fail-${kind}`)) {
  console.log(JSON.stringify({ is_error: true, result: 'usage limit reached' }));
  process.exit(1);
}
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
