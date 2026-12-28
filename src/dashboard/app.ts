/** The dashboard's web service. It answers only this computer, runs one job at a time and uploads only what the owner approved. */
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { config, p as root } from '../core/config';
import { openInBrowser } from '../core/platform';
import type { Report } from '../core/progress';
import { ProjectInput, Settings, type Project } from '../core/schema';
import {
  commitProject,
  copyProject,
  history,
  listProjects,
  loadProject,
  projectDir,
  redo,
  renameProject,
  restore,
  saveProject,
  trashProject,
  undo,
  untrashProject,
} from '../core/store';
import { mixAudio } from '../audio/mix';
import { checkProject } from '../quality';
import {
  disconnect,
  finishSignIn,
  hasKeys,
  isLogin,
  publicAccounts,
  redirectUri,
  setRule,
  signInUrl,
  type Login,
} from '../publish/accounts';
import { checkUpload, uploadByRule, uploads, uploadVideo, waitingAccounts, type UploadOptions } from '../publish';
import { approve, isCurrent, videoFile, type Quality } from '../render';
import { findIdeas, IdeaRequest, lastIdeas } from '../research/ideas';
import { dropPitch, lastPitch, makePitch } from '../research/pitch';
import { brain, resetBrain } from '../scriptwriter/llm';
import { checks, installActor, installClone, installModels, installNepali, testVoice, testWriting } from '../setup';
import { saveEnv, type EnvName } from '../setup/env';
import { missingSettings, readChannel, saveChannel } from '../storytelling/channel';
import { ownerCheck } from '../storytelling/check';
import { scriptNotes } from '../storytelling/review';
import { learnVoice, readGuide, resetRules, RULES_LIMIT, saveRules, saveVoice } from '../storytelling/guide';
import { firstTest, resultRows, saveNumbers } from '../storytelling/results';
import { youtubeDetails } from '../storytelling/youtube';
import {
  createFromPitch,
  createProject,
  createShort,
  listDrafts,
  produce,
  removeDraft,
  repackage,
  reviewProject,
  resumeDraft,
  sampleProject,
  thumbnails,
  writeScriptDoc,
} from '../studio';
import { editProject, improveScript, regenerateScene, useHook } from '../video-editor';
import { copyScene, deleteScene, editLines, moveScene, sayAgain, type LineEdit } from '../video-editor/manual';
import { ensureVoices, importRecording, narratorChoices, unspoken, voiceSample } from '../voiceover';
import { hasActor } from '../voiceover/actor';
import { hasClone, hasMyVoice, MY_VOICE, removeMyVoice, saveMyVoice } from '../voiceover/clone';
import { elevenVoices } from '../voiceover/elevenlabs';
import { hasModel, hasNepali } from '../voiceover/local';
import { Busy, JobRunner } from './jobs';

const MUSIC = ['mp3', 'wav', 'm4a', 'ogg'];
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const media = (p: Project, q: Quality) => {
  const file = videoFile(p, q),
    stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  return {
    url: `/api/projects/${p.id}/file/${path.basename(file)}?v=${Math.round(stat.mtimeMs)}`,
    current: isCurrent(p, q),
    mb: Math.round(stat.size / 1e5) / 10,
  };
};
const pictures = (id: string) => {
  const dir = projectDir(id, 'thumbnails');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort((a, b) => Number(a.startsWith('cover')) - Number(b.startsWith('cover')) || a.localeCompare(b))
    .map((f) => `/api/projects/${id}/file/thumbnails/${f}?v=${Math.round(fs.statSync(path.join(dir, f)).mtimeMs)}`);
};
const ownMusic = (id: string) => MUSIC.map((x) => projectDir(id, `music.${x}`)).filter((f) => fs.existsSync(f));

function view(p: Project) {
  const quality = projectDir(p.id, 'quality.json'),
    h = history(p.id);
  return {
    project: p,
    history: h,
    canRedo: h.entries.some((e, i) => (e.from ?? h.entries[i - 1]?.version) === h.cursor && e.version !== h.cursor),
    preview: media(p, 'preview'),
    final: media(p, 'final'),
    qc: fs.existsSync(quality) ? JSON.parse(fs.readFileSync(quality, 'utf8')) : null,
    thumbs: pictures(p.id),
    youtube: youtubeDetails(p),
    ownerCheck: ownerCheck(p),
    review: scriptNotes(p),
    ownMusic: ownMusic(p.id).length > 0,
    uploads: uploads(p.id),
  };
}
const status = () => ({
  brain: brain(),
  model: config.llm.model,
  elevenlabs: Boolean(config.elevenlabs.key),
  kokoro: hasModel('kokoro'),
  align: hasModel('align'),
  voices: narratorChoices().kokoro,
  nepali: { installed: hasNepali(), voices: narratorChoices().nepali },
  lifelike: { installed: hasActor(), voices: narratorChoices().actors },
  myVoice: { ready: hasMyVoice() && hasClone(), installed: hasClone() },
  sample: fs.existsSync(root('templates/sample.json')),
  checks: checks(),
  keys: { anthropic: Boolean(process.env.ANTHROPIC_API_KEY), elevenlabs: Boolean(config.elevenlabs.key) },
  voice: Boolean(readGuide().voice),
  channel: { ...readChannel(), missing: missingSettings() },
  cloudAudio: process.env.STUDIO_AUDIO === 'elevenlabs',
  folders: { projects: config.projects, renders: config.renders },
  accounts: publicAccounts(),
  logins: (['youtube', 'meta', 'tiktok'] as const).map((id) => ({ id, keys: hasKeys(id), redirect: redirectUri(id) })),
});

export function createApp() {
  const app = express(),
    jobs = new JobRunner(),
    uploads = path.join(config.cache, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: uploads,
      filename: (_q, f, done) =>
        done(
          null,
          `${Date.now()}-${path
            .basename(f.originalname)
            .replace(/[^\w.-]+/g, '_')
            .slice(-80)}`,
        ),
    }),
    limits: { fileSize: 300e6, files: 8 },
  });

  // Only pages served from this computer may talk to the studio.
  app.use((q, r, next) => {
    const origin = q.headers.origin;
    if (!LOCAL.test(q.headers.host ?? '') || (origin && !LOCAL.test(origin.replace(/^https?:\/\//, ''))))
      return void r.status(403).send('The dashboard only answers on this computer.');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const project = (q: Request) => loadProject(String(q.params.id));
  type Handler = (q: Request, r: Response) => unknown;
  const wrap = (f: Handler) => (q: Request, r: Response, next: NextFunction) => {
    Promise.resolve()
      .then(() => f(q, r))
      .catch(next);
  };
  /** Quick changes: refused while a job is running, so the two cannot overwrite each other. */
  const change = (f: Handler) =>
    wrap(async (q, r) => {
      jobs.assertIdle();
      const result = await f(q, r);
      if (!r.headersSent) r.json(result ?? { ok: true });
    });

  /** The player's pictures follow the narration, so a version without its own narration gets one straight away. */
  const speakIfNeeded = (p: Project) => {
    if (unspoken(p).length)
      jobs.start('Recording the narration', p.id, async (report) => {
        await ensureVoices(p, report);
        saveProject(p);
      });
  };
  const arrive = (p: Project) => {
    writeScriptDoc(p);
    speakIfNeeded(p);
  };

  // The studio itself
  app.get(
    '/api/status',
    wrap((_q, r) => r.json(status())),
  );
  app.get('/api/events', (_q, r) => jobs.subscribe(r));
  app.post(
    '/api/stop',
    wrap((_q, r) => {
      jobs.stop();
      r.json({ ok: true });
    }),
  );
  app.post(
    '/api/setup/models',
    wrap((_q, r) =>
      r.json(
        jobs.start('Installing voices', undefined, async (report) => {
          await installModels(report);
          return { message: 'Voices are installed.' };
        }),
      ),
    ),
  );
  app.post(
    '/api/setup/nepali',
    wrap((_q, r) =>
      r.json(
        jobs.start('Installing the Nepali voices', undefined, async (report) => {
          await installNepali(report);
          return { message: 'The Nepali voices are installed. Choose Nepali under Language for a new video.' };
        }),
      ),
    ),
  );
  app.post(
    '/api/setup/lifelike',
    wrap((_q, r) =>
      r.json(
        jobs.start('Installing the lifelike voices', undefined, async (report) => {
          await installModels(report);
          await installActor(report);
          return { message: 'The lifelike voices are installed. New videos use Aiden.' };
        }),
      ),
    ),
  );
  app.post(
    '/api/setup/keys',
    change((q) => {
      const b = q.body as Partial<Record<EnvName, string>>;
      saveEnv(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, String(v).trim()])));
      resetBrain();
      return status();
    }),
  );
  app.post(
    '/api/setup/test',
    wrap(async (q, r) => {
      resetBrain();
      r.json({ message: await (q.body.what === 'voice' ? testVoice() : testWriting()) });
    }),
  );
  app.get(
    '/api/voices',
    wrap(async (_q, r) => r.json(config.elevenlabs.key ? await elevenVoices() : [])),
  );
  app.get(
    '/api/voices/:name/sample',
    wrap(async (q, r) => r.sendFile(await voiceSample(String(q.params.name)), { dotfiles: 'allow' })),
  );
  app.post(
    '/api/my-voice',
    upload.single('file'),
    wrap((q, r) => {
      const file = q.file?.path;
      if (!file) throw new Error('Record your voice or choose a recording first.');
      if (q.body.mine !== 'yes') {
        fs.rmSync(file, { force: true });
        throw new Error('Tick the box to confirm this is your own voice, or that its owner said yes.');
      }
      r.json(
        jobs.start('Copying your voice', undefined, async (report) => {
          try {
            report({ stage: 'voice', message: 'Listening to your recording' });
            await saveMyVoice(file);
          } finally {
            fs.rmSync(file, { force: true });
          }
          await installModels(report);
          await installClone(report);
          report({ stage: 'voice', message: 'Speaking a first sentence in your voice' });
          await voiceSample(MY_VOICE);
          return { message: 'Your voice is ready. Press Listen on the Setup page to hear it.' };
        }),
      );
    }),
  );
  app.delete(
    '/api/my-voice',
    change(() => {
      removeMyVoice();
      return status();
    }),
  );
  app.post(
    '/api/open-folder',
    wrap((q, r) => {
      const dir = q.body.id ? projectDir(String(q.body.id)) : config.renders;
      fs.mkdirSync(dir, { recursive: true });
      openInBrowser(path.resolve(dir));
      r.json({ ok: true });
    }),
  );

  // Ideas, rules and voice
  app.get(
    '/api/ideas',
    wrap((_q, r) => r.json(lastIdeas())),
  );
  app.post(
    '/api/ideas',
    wrap((q, r) => {
      const request = IdeaRequest.parse(q.body);
      r.json(
        jobs.start(
          'Finding ideas',
          undefined,
          async (report) => {
            const { ideas } = await findIdeas(request, report);
            return { message: `${ideas.length} ideas are ready.` };
          },
          true,
        ),
      );
    }),
  );
  const guide = () => ({ ...readGuide(), limit: RULES_LIMIT, channel: readChannel() });
  app.get(
    '/api/style',
    wrap((_q, r) => r.json(guide())),
  );
  app.put(
    '/api/style',
    change((q) => {
      if (typeof q.body.rules === 'string') saveRules(q.body.rules);
      if (typeof q.body.voice === 'string') saveVoice(q.body.voice);
      if (q.body.channel) saveChannel(q.body.channel);
      return guide();
    }),
  );
  app.delete(
    '/api/style/rules',
    change(() => {
      resetRules();
      return guide();
    }),
  );
  app.post(
    '/api/style/learn',
    upload.array('files'),
    wrap((q, r) => {
      const files = ((q.files as Express.Multer.File[]) ?? []).map((f) => f.path),
        text = String(q.body.text ?? '');
      r.json(
        jobs.start(
          'Learning your voice',
          undefined,
          async (report) => {
            try {
              await learnVoice(files, text, report);
            } finally {
              for (const f of files) fs.rmSync(f, { force: true });
            }
            return { message: 'New scripts will sound like you.' };
          },
          true,
        ),
      );
    }),
  );

  const results = () => {
    const rows = resultRows();
    return { rows, test: firstTest(rows) };
  };
  app.get(
    '/api/results',
    wrap((_q, r) => r.json(results())),
  );
  app.put(
    '/api/results/:id',
    wrap((q, r) => {
      saveNumbers(project(q).id, q.body);
      r.json(results());
    }),
  );

  // Making videos
  /** A finished video goes straight to the accounts the owner has set to receive videos without approval. */
  const rendered = async (p: Project, qc: { ok: boolean }, ready: string, report: Report) => {
    const sent = await uploadByRule(p, 'rendered', report, qc);
    return `${qc.ok ? ready : 'Rendered, but some checks failed.'}${sent && ` ${sent}`}`;
  };
  const finish = async (p: Project, render: boolean, report: Parameters<typeof thumbnails>[1]) => {
    await thumbnails(p, report);
    if (!render) return { projectId: p.id, message: 'Your video is ready to look at.' };
    const { qc } = await produce(p, 'final', report);
    return {
      projectId: p.id,
      message: await rendered(p, qc, 'Your video is ready. Watch it, then approve it.', report),
    };
  };
  const optional = (v?: string) => v || undefined;
  const request = (q: Request) => {
    const b = q.body as Record<string, string>;
    const input = ProjectInput.parse({
      topic: b.topic ?? '',
      url: optional(b.url),
      sourceFiles: ((q.files as Express.Multer.File[]) ?? []).map((f) => f.path),
      language: optional(b.language),
      age: optional(b.age),
      audience: optional(b.audience),
      take: b.take ?? '',
      tone: optional(b.tone),
      complexity: optional(b.complexity),
      duration: b.duration ? Number(b.duration) : undefined,
    });
    const settings = Settings.parse({
      format: b.format,
      style: optional(b.style),
      voice: { provider: b.provider || 'auto', narrator: b.narrator ?? '' },
    });
    return { input, settings, render: b.render === 'true' };
  };
  /** Stage 1 stops here. Nothing is built until the owner picks an angle. */
  app.post(
    '/api/pitch',
    upload.array('files'),
    wrap((q, r) => {
      const { input, settings } = request(q);
      r.json(
        jobs.start('Looking for the best angles', undefined, async (report) => {
          await makePitch(input, settings, report);
          return { message: 'Three angles are ready. Choose one.' };
        }),
      );
    }),
  );
  app.get(
    '/api/pitch',
    wrap((_q, r) => {
      const p = lastPitch();
      r.json(p && { ...p, research: undefined, sources: p.research.sources });
    }),
  );
  app.delete(
    '/api/pitch',
    change(() => dropPitch()),
  );
  app.post(
    '/api/pitch/build',
    wrap((q, r) =>
      r.json(
        jobs.start('Making your video', undefined, async (report) =>
          finish(await createFromPitch(q.body, report), q.body.render === true, report),
        ),
      ),
    ),
  );
  app.post(
    '/api/projects/:id/shorts/:n',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Making the Short', undefined, async (report) =>
          finish(await createShort(p, Number(q.params.n), report), true, report),
        ),
      );
    }),
  );
  app.post(
    '/api/create',
    upload.array('files'),
    wrap((q, r) => {
      const { input, settings, render } = request(q);
      r.json(
        jobs.start('Making your video', undefined, async (report) =>
          finish(await createProject(input, settings, report), render, report),
        ),
      );
    }),
  );
  app.get(
    '/api/drafts',
    wrap((_q, r) => r.json(jobs.running ? [] : listDrafts())),
  );
  app.post(
    '/api/drafts/:id/resume',
    wrap((q, r) =>
      r.json(
        jobs.start('Carrying on with your video', undefined, async (report) =>
          finish(await resumeDraft(String(q.params.id), report), q.body.render === true, report),
        ),
      ),
    ),
  );
  app.delete(
    '/api/drafts/:id',
    change((q) => removeDraft(String(q.params.id))),
  );
  app.post(
    '/api/sample',
    change(() => {
      const p = sampleProject();
      speakIfNeeded(p);
      return { id: p.id };
    }),
  );

  // Projects
  app.get(
    '/api/projects',
    wrap((_q, r) =>
      r.json(
        listProjects().map((p) => ({
          id: p.id,
          title: p.script.title,
          format: p.settings.format,
          status: p.status,
          scenes: p.scenes.length,
          updatedAt: p.updatedAt,
          picture: pictures(p.id).find((f) => f.includes('thumbnail-1')),
        })),
      ),
    ),
  );
  app.get(
    '/api/projects/:id',
    wrap((q, r) => r.json(view(project(q)))),
  );
  app.post(
    '/api/projects/:id/rename',
    change((q) => void renameProject(String(q.params.id), String(q.body.title))),
  );
  app.post(
    '/api/projects/:id/copy',
    change((q) => ({ id: copyProject(String(q.params.id)).id })),
  );
  app.delete(
    '/api/projects/:id',
    change((q) => ({ trashed: trashProject(String(q.params.id)) })),
  );
  app.post(
    '/api/untrash',
    change((q) => ({ id: untrashProject(String(q.body.name)) })),
  );
  app.get(
    '/api/projects/:id/sound',
    wrap(async (q, r) => {
      const p = project(q);
      await ensureVoices(p, () => {});
      r.sendFile(path.resolve(await mixAudio(p, () => {})), { dotfiles: 'allow' });
    }),
  );
  app.get(
    '/api/projects/:id/file/*path',
    wrap((q, r) => {
      const dir = path.resolve(projectDir(String(q.params.id))),
        file = path.resolve(dir, ...(q.params.path as unknown as string[]));
      if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) return r.status(404).end();
      if (q.query.download) r.attachment(`${q.params.id}-${path.basename(file)}`);
      r.sendFile(file, { dotfiles: 'allow' });
    }),
  );

  // Editing with words
  app.post(
    '/api/projects/:id/edit',
    wrap((q, r) => {
      const p = project(q),
        text = String(q.body.text ?? '').trim();
      if (!text) throw new Error('Say what you want to change.');
      r.json(
        jobs.start(text, p.id, async (report) => {
          const e = await editProject(p, text, report);
          writeScriptDoc(e.project);
          return { message: e.summary, changed: e.changed };
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/hook/:n',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Opening with a different hook', p.id, async (report) => {
          const e = await useHook(p, Number(q.params.n), report);
          writeScriptDoc(e.project);
          return { message: e.summary, changed: e.changed };
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/scenes/:scene',
    wrap((q, r) => {
      const p = project(q),
        scene = String(q.params.scene),
        n = p.scenes.findIndex((x) => x.id === scene) + 1;
      r.json(
        jobs.start(`New version of scene ${n}`, p.id, async (report) => {
          const e = await regenerateScene(p, scene, String(q.body.instruction ?? ''), report);
          writeScriptDoc(e.project);
          return { message: e.summary, changed: e.changed };
        }),
      );
    }),
  );

  // Editing by hand
  app.put(
    '/api/projects/:id/scenes/:scene/lines',
    change((q) => {
      const p = project(q),
        note = editLines(p, String(q.params.scene), q.body.lines as LineEdit[]);
      return jobs.start('Recording the new words', p.id, async (report) => {
        await ensureVoices(p, report);
        commitProject(p, note);
        writeScriptDoc(p);
        return { message: 'The scene uses your words.', changed: [String(q.params.scene)] };
      });
    }),
  );
  app.post(
    '/api/projects/:id/scenes/:scene/again',
    change((q) => {
      const p = project(q),
        note = sayAgain(p, String(q.params.scene));
      return jobs.start('Saying the scene differently', p.id, async (report) => {
        await ensureVoices(p, report);
        commitProject(p, note);
        return {
          message: 'The scene has a new reading. Undo brings the old one back.',
          changed: [String(q.params.scene)],
        };
      });
    }),
  );
  app.post(
    '/api/projects/:id/scenes/:scene/move',
    change((q) => writeScriptDoc(moveScene(project(q), String(q.params.scene), Number(q.body.to)))),
  );
  app.post(
    '/api/projects/:id/scenes/:scene/copy',
    change(async (q) => {
      const p = copyScene(project(q), String(q.params.scene));
      await ensureVoices(p, () => {});
      saveProject(p);
      writeScriptDoc(p);
    }),
  );
  app.delete(
    '/api/projects/:id/scenes/:scene',
    change((q) => writeScriptDoc(deleteScene(project(q), String(q.params.scene)))),
  );
  app.post(
    '/api/projects/:id/settings',
    change((q) => {
      const p = project(q),
        b = q.body as Partial<Settings>,
        s = p.settings;
      const next = Settings.parse({
        ...s,
        ...b,
        format: s.format,
        subtitles: { ...s.subtitles, ...b.subtitles },
        voice: { ...s.voice, ...b.voice },
        audio: { ...s.audio, ...b.audio },
      });
      const newVoice = JSON.stringify(next.voice) !== JSON.stringify(s.voice);
      p.settings = next;
      p.status = 'draft';
      const note = `Settings: ${Object.keys(b).join(', ')}`;
      if (!newVoice) return void commitProject(p, note);
      return jobs.start('Recording the new voice', p.id, async (report) => {
        await ensureVoices(p, report);
        commitProject(p, note);
      });
    }),
  );
  app.post(
    '/api/projects/:id/undo',
    change((q) => arrive(undo(String(q.params.id)).project)),
  );
  app.post(
    '/api/projects/:id/redo',
    change((q) => arrive(redo(String(q.params.id)).project)),
  );
  app.post(
    '/api/projects/:id/restore/:v',
    change((q) => arrive(restore(String(q.params.id), Number(q.params.v)))),
  );

  // Sound
  app.post(
    '/api/projects/:id/recording',
    upload.single('file'),
    wrap((q, r) => {
      const p = project(q),
        file = q.file;
      if (!file) throw new Error('Choose an audio file.');
      r.json(
        jobs.start('Matching your recording to the script', p.id, async (report) => {
          const k = await importRecording(p, file.path, report, q.body.scene || undefined);
          p.status = 'draft';
          commitProject(p, 'Own recording');
          return { message: `Recognised ${Math.round(k * 100)}% of the script. Animation now follows your voice.` };
        }),
      );
    }),
  );
  app.delete(
    '/api/projects/:id/recording',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Back to the generated voice', p.id, async (report) => {
          for (const k of Object.keys(p.voices)) if (p.voices[k].provider === 'recording') delete p.voices[k];
          await ensureVoices(p, report);
          commitProject(p, 'Back to the generated voice');
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/music',
    upload.single('file'),
    change((q) => {
      const p = project(q),
        ext = path
          .extname(q.file?.originalname ?? '')
          .slice(1)
          .toLowerCase();
      if (!q.file || !MUSIC.includes(ext)) throw new Error(`Choose a music file: ${MUSIC.join(', ')}.`);
      for (const f of ownMusic(p.id)) fs.rmSync(f);
      fs.copyFileSync(q.file.path, projectDir(p.id, `music.${ext}`));
      fs.rmSync(q.file.path);
      p.status = 'draft';
      saveProject(p);
    }),
  );
  app.delete(
    '/api/projects/:id/music',
    change((q) => {
      const p = project(q);
      for (const f of ownMusic(p.id)) fs.rmSync(f);
      p.status = 'draft';
      saveProject(p);
    }),
  );

  // Finishing
  app.post(
    '/api/projects/:id/render',
    wrap((q, r) => {
      const p = project(q),
        quality: Quality = q.body.quality === 'final' ? 'final' : 'preview';
      r.json(
        jobs.start(quality === 'final' ? 'Rendering the final video' : 'Rendering a preview', p.id, async (report) => {
          const o = await produce(p, quality, report);
          if (quality === 'preview')
            return { message: o.qc.ok ? 'Ready to watch.' : 'Rendered, but some checks failed.' };
          return { message: await rendered(p, o.qc, 'Ready to watch.', report) };
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/thumbnails',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Drawing thumbnails', p.id, async (report) => {
          await thumbnails(p, report, Boolean(q.body.fresh));
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/packaging',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Writing titles, description and tags', p.id, async (report) => {
          await repackage(p, report);
          return { message: 'New titles, description and tags are ready.' };
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/review',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        q.body.fix
          ? jobs.start('Improving the script', p.id, async (report) => {
              const e = await improveScript(p, report);
              writeScriptDoc(e.project);
              return { message: e.summary, changed: e.changed };
            })
          : jobs.start('Checking the script', p.id, async (report) => {
              await reviewProject(p, report);
              return { message: 'The script is checked. The results are under Checks.' };
            }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/check',
    wrap((q, r) => {
      const p = project(q);
      r.json(
        jobs.start('Checking quality', p.id, async (report) => {
          await checkProject(p, report);
        }),
      );
    }),
  );
  app.post(
    '/api/projects/:id/approve',
    change((q) => {
      const p = project(q),
        quality = projectDir(p.id, 'quality.json');
      if (fs.existsSync(quality) && JSON.parse(fs.readFileSync(quality, 'utf8')).ok === false)
        throw new Error('Some checks failed. Fix them and render again before approving.');
      const file = approve(p);
      if (waitingAccounts(p, 'approved').length)
        jobs.start('Uploading the video', p.id, async (report) => ({
          message: await uploadByRule(p, 'approved', report),
        }));
      return { file };
    }),
  );
  const sendVideo = (p: Project, o: UploadOptions) => {
    checkUpload(p, o);
    return jobs.start('Uploading the video', p.id, async (report) => ({ message: await uploadVideo(p, o, report) }));
  };
  app.post(
    '/api/projects/:id/upload',
    wrap((q, r) => {
      const { accounts, visibility, ai, thumbnail, again } = q.body as UploadOptions;
      r.json(
        sendVideo(project(q), {
          accounts: Array.isArray(accounts) ? accounts.map(String) : [],
          visibility,
          ai: ai !== false,
          thumbnail: [1, 2, 3].find((n) => n === Number(thumbnail)),
          again: again === true,
        }),
      );
    }),
  );

  // Accounts. The owner signs in on the platform's own page, which then sends them back here.
  let news: { ok: boolean; text: string } | null = null;
  const login = (q: Request): Login => {
    const name = String(q.params.login);
    if (!isLogin(name)) throw new Error('The studio does not know that platform.');
    return name;
  };
  app.get(
    '/api/accounts/:login/start',
    wrap((q, r) => r.redirect(signInUrl(login(q)))),
  );
  app.get(
    '/api/accounts/:login/done',
    wrap(async (q, r) => {
      const { state, code, error } = Object.fromEntries(Object.entries(q.query).map(([k, v]) => [k, String(v)]));
      try {
        news = { ok: true, text: `Connected: ${(await finishSignIn(login(q), { state, code, error })).join(', ')}.` };
      } catch (e) {
        news = { ok: false, text: (e as Error).message };
      }
      // A fresh address, so the code that came with the visit does not stay in the browser's history.
      r.redirect('/#setup');
    }),
  );
  app.get(
    '/api/accounts/news',
    wrap((_q, r) => {
      r.json(news);
      news = null;
    }),
  );
  app.put(
    '/api/accounts/:account',
    change((q) => {
      setRule(String(q.params.account), q.body.rule);
      return status();
    }),
  );
  app.delete(
    '/api/accounts/:account',
    change(async (q) => {
      await disconnect(String(q.params.account));
      return status();
    }),
  );

  app.use('/fonts', express.static(root('assets/fonts')));
  app.use('/build', express.static(path.join(config.cache, 'web'), { dotfiles: 'allow' }));
  app.get('/', (_q, r) => r.sendFile(root('src/dashboard/web/index.html')));
  app.use((e: Error, _q: Request, r: Response, _n: NextFunction) => {
    r.status(e instanceof Busy ? 409 : 400).json({ error: friendly(e) });
  });
  return { app, jobs };
}
/** Schema errors are for programmers; say which field was wrong instead. */
function friendly(e: Error & { issues?: { path: PropertyKey[]; message: string }[] }) {
  return e.issues ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') : e.message;
}
