import { continueRender, delayRender, staticFile } from 'remotion';
let started = false;
export function loadFonts() {
  if (started || typeof document === 'undefined') return;
  started = true;
  const handle = delayRender('fonts');
  Promise.all(
    [
      ['Londrina', '900', 'londrina-solid-latin-900-normal'],
      ['Londrina', '400', 'londrina-solid-latin-400-normal'],
      ['Patrick', '400', 'patrick-hand-latin-400-normal'],
      ['Baloo', '900', 'baloo-2-devanagari-800-normal'],
      ['Kalam', '400', 'kalam-devanagari-400-normal'],
    ].map(async ([family, weight, f]) => {
      const face = new FontFace(family, `url(${staticFile(`fonts/${f}.woff2`)})`, { weight });
      document.fonts.add(await face.load());
    }),
  ).then(
    () => continueRender(handle),
    (e) => {
      console.error('Font failed to load', e);
      continueRender(handle);
    },
  );
}
