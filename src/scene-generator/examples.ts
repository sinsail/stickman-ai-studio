const ex = (narration: string, scene: object) => `Narration: ${narration}\n${JSON.stringify(scene)}`;
export const EXAMPLES = [
  ex('"Imagine you have to deliver one hundred packages. But you only have one delivery truck."', {
    id: 's01', visual: 'Stix smiles into the camera until a hundred boxes crash down behind them, then one tiny truck rolls up.', background: { type: 'street' },
    characters: [{ id: 'stix', cast: 'stix', x: 24, expression: 'happy' }],
    props: [{ id: 'pile', type: 'box', x: 68, count: 30, layout: 'pile', enter: 'one hundred', enterStyle: 'drop' }, { id: 'truck', type: 'truck', x: 44, size: 'small', enter: 'one delivery truck', enterStyle: 'slide-left', layer: 'front' }],
    timeline: [{ at: 'start', target: 'camera', do: 'zoom', to: 'stix', amount: 1.7 }, { at: 'start', target: 'stix', do: 'talk' }, { at: 'one hundred', target: 'camera', do: 'reset', dur: 0.5 }, { at: 'one hundred +0.2', target: 'stix', do: 'shock', to: 'pile' }, { at: 'But you', target: 'stix', do: 'scratch' }, { at: 'one delivery truck +0.4', target: 'truck', do: 'bounce' }, { at: 'delivery truck +0.6', target: 'stix', do: 'facepalm' }],
    sfx: [{ at: 'delivery truck +0.7', sound: 'fail' }], transition: 'wipe', hold: 0.8,
  }),
  ex('"Your brain does this too. Peanut butter and..." [pip] "Jelly!" "See? You did not think. You predicted."', {
    id: 's07', visual: 'Pip shouts the missing word before the empty tile can even land, and is amazed at their own brain.', background: { type: 'classroom' },
    characters: [{ id: 'noodle', cast: 'noodle', x: 16 }, { id: 'pip', cast: 'pip', x: 84, facing: 'left' }],
    props: [{ id: 'pb', type: 'token', x: 38, y: 48, label: 'peanut', size: 'large', enter: 'Peanut' }, { id: 'and', type: 'token', x: 62, y: 48, label: '???', size: 'large', color: 'yellow', enter: 'and', enterStyle: 'drop' }, { id: 'brain', type: 'brain', x: 62, y: 14, size: 'large', enter: 'You predicted', enterStyle: 'pop' }],
    texts: [{ id: 't1', text: 'PREDICTED', style: 'stamp', pos: 'top', at: 'predicted', color: 'red' }],
    timeline: [{ at: 'start', target: 'noodle', do: 'explain' }, { at: 'Peanut', target: 'noodle', do: 'point', to: 'pb' }, { at: 'and', target: 'and', do: 'wobble' }, { at: 'Jelly', target: 'pip', do: 'jump' }, { at: 'Jelly', target: 'and', do: 'label', text: 'jelly' }, { at: 'Jelly +0.15', target: 'and', do: 'check' }, { at: 'did not think', target: 'pip', do: 'scratch' }, { at: 'predicted', target: 'brain', do: 'glow', color: 'yellow' }, { at: 'predicted +0.2', target: 'pip', do: 'surprised', to: 'brain' }],
    transition: 'cut', hold: 0.6,
  }),
  ex('"Every time it answers, the machine rolls weighted dice. Nine times out of ten, it lands on the obvious word."', {
    id: 's11', visual: 'Bit throws dice into a machine and the ranked guesses fill up next to them.', background: { type: 'plain' },
    characters: [{ id: 'bit', cast: 'bit', x: 14 }], props: [{ id: 'dice', type: 'dice', x: 22, y: 30, size: 'small' }, { id: 'machine', type: 'machine', x: 32, size: 'large', label: 'AI' }],
    diagrams: [{ id: 'odds', type: 'probabilities', area: 'right', title: 'next word?', enter: 'Nine times', items: [{ label: 'obvious', value: 90, at: 'Nine' }, { label: 'odd', value: 10, at: 'lands' }] }],
    timeline: [{ at: 'start', target: 'dice', do: 'attach', to: 'bit' }, { at: 'start', target: 'bit', do: 'carry' }, { at: 'rolls', target: 'bit', do: 'throw' }, { at: 'rolls +0.2', target: 'dice', do: 'move', to: 'machine', y: 35, style: 'arc' }, { at: 'weighted dice +0.3', target: 'machine', do: 'shake' }, { at: 'weighted dice +0.4', target: 'dice', do: 'hide' }, { at: 'Nine', target: 'bit', do: 'point', to: 'odds' }, { at: 'obvious', target: 'odds', do: 'highlight', amount: 1 }, { at: 'end', target: 'bit', do: 'shrug' }],
    transition: 'iris',
  }),
].join('\n\n');
