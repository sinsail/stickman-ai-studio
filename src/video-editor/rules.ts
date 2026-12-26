/** Plain requests about the whole video are settings, not rewrites. They are instant and need no AI. */
import type { Settings } from '../core/schema';
export interface Quick {
  apply: (s: Settings) => void;
  say: string;
}
const clamp = (v: number, a: number, b: number) => Math.round(Math.min(b, Math.max(a, v)) * 100) / 100;
const more = /\b(increase|bigger|larger|big|louder|more|raise|up|higher|enlarge)\b/,
  less = /\b(decrease|smaller|reduce|quieter|less|lower|down|softer|shrink|small)\b/;
export function quickEdit(text: string): Quick | null {
  const q = text
    .toLowerCase()
    .replace(/[.!]+$/, '')
    .trim();
  // Anything that names a place in the video, or asks for several things, needs real understanding.
  if (
    /\bscenes?\b|\bfirst\b|\bsecond\b|\bopening\b|\bhook\b|\bending\b|\bintro\b|\bpart\b|\bwhen\b|\bat \d|\d+ ?s(ec|\b)|\band\b|,|\bbut\b/.test(
      q,
    ) ||
    q.split(/\s+/).length > 12
  )
    return null;
  const dir = less.test(q) ? -1 : more.test(q) ? 1 : 0;
  if (/\b(subtitles?|captions?)\b/.test(q)) {
    if (/\b(hide|remove|turn off|no|without|disable)\b/.test(q))
      return {
        apply: (s) => {
          s.subtitles.show = false;
        },
        say: 'Subtitles are off.',
      };
    if (/\b(show|turn on|enable|bring back)\b/.test(q))
      return {
        apply: (s) => {
          s.subtitles.show = true;
        },
        say: 'Subtitles are on.',
      };
    if (dir)
      return {
        apply: (s) => {
          s.subtitles.scale = clamp(s.subtitles.scale + 0.25 * dir, 0.5, 2.2);
        },
        say: `Subtitles are ${dir > 0 ? 'larger' : 'smaller'}.`,
      };
  }
  if (/\bmusic\b/.test(q)) {
    if (/\b(remove|no|mute|turn off|without)\b/.test(q))
      return {
        apply: (s) => {
          s.audio.music = 0;
        },
        say: 'Music is off.',
      };
    if (dir)
      return {
        apply: (s) => {
          s.audio.music = clamp(s.audio.music + 0.2 * dir, 0, 1);
        },
        say: `Music is ${dir > 0 ? 'louder' : 'quieter'}.`,
      };
  }
  if (/\b(sound effects?|sfx)\b/.test(q)) {
    if (/\b(remove|no|mute|turn off|without)\b/.test(q))
      return {
        apply: (s) => {
          s.audio.sfx = 0;
        },
        say: 'Sound effects are off.',
      };
    if (/\b(louder|quieter|softer|volume)\b/.test(q) && dir)
      return {
        apply: (s) => {
          s.audio.sfx = clamp(s.audio.sfx + 0.3 * dir, 0, 1.5);
        },
        say: `Sound effects are ${dir > 0 ? 'louder' : 'quieter'}.`,
      };
  }
  if (/\b(voice|narrat\w+|talk\w*|speech|speak\w*)\b/.test(q) && /\b(fast\w*|slow\w*|quick\w*)\b/.test(q)) {
    const f = /fast|quick/.test(q) ? 1.1 : 0.9;
    return {
      apply: (s) => {
        s.voice.speed = clamp(s.voice.speed * f, 0.6, 1.6);
      },
      say: `The voice is ${f > 1 ? 'faster' : 'slower'}. Every scene is re-timed to match.`,
    };
  }
  if (
    /\banimations?\b|\bmovements?\b|\bmotion\b/.test(q) &&
    /\b(fast\w*|slow\w*|quick\w*|speed up|snappier)\b/.test(q)
  ) {
    const f = /slow/.test(q) ? 0.8 : 1.25;
    return {
      apply: (s) => {
        s.tempo = clamp(s.tempo * f, 0.5, 2);
      },
      say: `Characters, props and camera move ${f > 1 ? 'faster' : 'slower'}.`,
    };
  }
  if (/\bexpressive\b|\bexaggerat\w+\b/.test(q)) {
    const d = /\bless\b|\bcalmer\b/.test(q) ? -0.25 : 0.25;
    return {
      apply: (s) => {
        s.expressiveness = clamp(s.expressiveness + d, 0.4, 1.8);
      },
      say: `Faces and poses are ${d > 0 ? 'bigger' : 'calmer'}.`,
    };
  }
  if (/\bbackgrounds?\b/.test(q)) {
    if (/\b(remove|no|blank|white|plain|none)\b/.test(q))
      return {
        apply: (s) => {
          s.backgroundDetail = 'none';
        },
        say: 'Backgrounds are removed.',
      };
    if (/\b(simple\w*|cleaner|less|minimal)\b/.test(q))
      return {
        apply: (s) => {
          s.backgroundDetail = s.backgroundDetail === 'full' ? 'simple' : 'none';
        },
        say: 'Backgrounds are simpler.',
      };
    if (/\b(detailed|richer|more|full)\b/.test(q))
      return {
        apply: (s) => {
          s.backgroundDetail = 'full';
        },
        say: 'Backgrounds have full detail.',
      };
  }
  const style = q.match(/\b(classic|notebook|pastel|bold)\b/);
  if (style && /\bstyle\b|\blook\b/.test(q))
    return {
      apply: (s) => {
        s.style = style[1] as Settings['style'];
      },
      say: `The look is now ${style[1]}.`,
    };
  return null;
}
