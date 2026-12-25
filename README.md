# Stickman AI Studio

Type a topic. Get an animated stickman explainer video with narration, sound effects, music, subtitles and thumbnails. Change it by saying what you want.

```bash
npm run video -- --topic "Explain how ChatGPT actually works."
```

## Install

You need Node 20 or newer and FFmpeg (`brew install ffmpeg`, `sudo apt install ffmpeg`, or [ffmpeg.org](https://ffmpeg.org) on Windows). `npm run setup` uses `curl` and `tar`.

**On Windows**, open Command Prompt (not PowerShell, which can block `npm`), run these, then open a new Command Prompt:

```bash
winget install OpenJS.NodeJS.LTS
```
```bash
winget install Git.Git
```
```bash
winget install Gyan.FFmpeg
```
```bash
winget install Anthropic.ClaudeCode
```

Windows support is written for but has only been tested on Linux so far. Then, on any computer, in the project folder:

```bash
npm install
```
```bash
npm run setup
```
```bash
npm run doctor
```

`setup` downloads about 600 MB of speech models that run on your computer: the Kokoro narrator, a word-timing model and Whisper. `doctor` shows what is connected.

**Claude writes the scripts and directs the scenes.** Connect it one of two ways:

- Claude Code: if the `claude` command is installed and signed in, there is nothing to set up. The studio runs it headless.
- Claude API:
```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

With `ant auth login`, also set `STUDIO_LLM=anthropic`. API requests turn on Claude's server-side fallback, so a declined request is retried on another model. The default API model needs 30-day data retention on your account; choose another with `STUDIO_MODEL`.

Keys belong in `.env` (copy `.env.example`). They are never written to a project, a log or the dashboard.

| Optional | What it adds |
|---|---|
| `npm run setup:chatterbox` | [Chatterbox](https://github.com/resemble-ai/chatterbox): more natural speech, and it can copy a real voice. Free, runs on your computer |
| `ELEVENLABS_API_KEY` | ElevenLabs voices instead of the local narrator |
| `STUDIO_AUDIO=elevenlabs` | ElevenLabs music and sound effects instead of the built-in synthesizer |

## Use the dashboard

```bash
npm run dashboard
```

Open http://localhost:4321. Enter a topic, link or files, choose format and length, and watch it being made. Then play the video in the page, click any scene, type changes, undo, record your own voice, render, download. It listens on your computer only.

## Use the command line

| Command | What it does |
|---|---|
| `npm run video -- --topic "How AI Actually Works"` | Research, script, scenes, voice, preview, thumbnails |
| `npm run video -- --url "https://example.com/article"` | The same, from an article |
| `npm run video -- --source paper.pdf --duration 5m` | From PDF, DOCX, Markdown, HTML or text |
| `npm run video -- --sample` | A finished example, no Claude needed |
| `npm run edit -- "Make the opening more interesting"` | Change it in plain English |
| `npm run scene -- --id 4` | Draw one scene |
| `npm run scene -- --id 4 --regenerate -i "use a kitchen"` | New version of one scene |
| `npm run preview` / `npm run render` | Half-size preview / full-size final video |
| `npm run subtitles` | SRT and VTT files |
| `npm run thumbnail` | Three thumbnails (`-- --new` for new ideas) |
| `npm run voice -- --file me.wav` | Use your own narration (`--id 4` for one scene, `--clear` to go back) |
| `npm run factcheck` | Check every claim (`-- --fix` corrects mistakes, `-- --accept 3` marks claim 3 as fine) |
| `npm run voice:add -- --file me.wav --name sam` | Copy a voice with Chatterbox |
| `npm run qc` | Quality check |
| `npm run approve` | Go through the publishing rules, then copy the finished video to `renders/` |
| `npm run undo` / `redo` / `history` / `restore -- 3` | Every change is a version |
| `npm run projects` | List projects. Add `--project <id>` to any command |

Options for `video`: `--duration 30s|60s|3m|5m|10m|15m|20m`, `--format short|long`, `--audience`, `--tone`, `--complexity simple|medium|deep`, `--style classic|notebook|pastel|bold`, `--voice bella|sarah|michael|george|...` or one of your own, `--provider chatterbox|kokoro|elevenlabs|silent`, `--fact-check fix|report|off`, `--final`, `--no-render`.

Nothing is ever published. `approve` refuses to run until the final file matches the current project, and only copies a file on your computer.

## Edit in plain English

> Make the opening hook more dramatic
> Add more humor to the first 30 seconds
> Replace scene 4 with a better visual analogy
> Add a funny reaction after the second explanation
> Increase the subtitle size

Claude picks the scenes your request is about, and only those are rewritten, re-voiced and redrawn. Requests about the whole look ("make the animation faster", "make the background simpler") are settings: instant, no Claude needed, but every scene has to be redrawn because every picture changes.

## Fact-check

Every new script is checked before anything is drawn:

1. **Research** has to give an exact quote for each fact. The studio opens the page or document and looks the quote up. If the page does not exist, or your document does not contain the quote, the fact loses its standing.
2. **The writer** may only use numbers, dates and names from those facts, and "verified" has to point at one of them.
3. **A separate fact-checker**, which did not write the script, lists every claim and searches for evidence against it. The studio looks up its quotes too. A claim without evidence becomes "not verified", whatever the checker said.
4. **Mistakes are corrected** with the smallest change, and the new lines are checked again. What is still open is listed for you.

A claim that is still wrong fails the quality check. Correct it, or mark it as fine if you checked it yourself. When you edit a scene, its check no longer counts until you run it again.

If you supply files, claims are checked against those files and not searched on the web. On-screen text and chart values are included when you run `npm run factcheck` on a finished project. The check adds a few minutes and more Claude usage. `--fact-check off` skips it.

## Real voices with Chatterbox

```bash
npm run setup:chatterbox
```

This needs Python 3.10, 3.11 or 3.12 and downloads several gigabytes (about 8 GB on Linux). It installs **Nano**, which works without a graphics card, or **Turbo** if you have an NVIDIA card. Choose with `-- --model nano` or `-- --model turbo`. After that, Chatterbox is used unless you set an ElevenLabs key or choose another voice engine.

To narrate in your own voice, record 10 to 15 seconds of clear speech:

```bash
npm run voice:add -- --file me.wav --name sam
```
```bash
npm run video -- --topic "Why is the sky blue?" --voice sam
```

- A recording named after a role recasts that character in every video: `host`, `kid`, `professor`, `boss`, `robot`, `villain`, `nana`, `friend`.
- Recordings stay in `assets/voices` on your computer and are never committed.
- Copy only your own voice, or one you have permission to use. Chatterbox puts an inaudible watermark in the speech it makes.
- Chatterbox sometimes drops or repeats words, so the studio listens to every line and tries again, up to three times. The line readings follow your punctuation; the emotion setting only changes the pace.
- Its makers stopped maintaining it in August 2026. The studio uses a fixed version.

## Your own voice, music and sounds

- **Voice**: to speak every word yourself, record the whole script (`projects/<id>/script.md`) in one take. It is cut into scenes and every word is timed, so animation and subtitles follow you. English only.
- **Music**: put `music.mp3` in the project folder, or `assets/music/playful.mp3` (any mood name) for all videos.
- **Sound effects**: `assets/sounds/pop.mp3` replaces the built-in `pop`. Names are in `src/core/catalog.ts`.

Use only audio you have the rights to.

## How it works

```
topic / link / files
  research         facts, each marked: from a source, from the web, or general knowledge
  scriptwriter     three hooks, narration, scene plan        <- storytelling: pacing and hook rules
  factcheck        every claim checked, mistakes corrected, corrections checked again
  scene-generator  each scene as JSON: characters, props, camera, beats pinned to spoken words
  voiceover        speech, then the time of every word
  animation-engine scene JSON + word times = what is on screen at any instant
  audio            effects from the action, music from the mood, mastered to -14 LUFS
  render           one clip per scene, cached by content, joined by FFmpeg
  quality          timing, sync, assets, loudness, resolution, full playback
```

Beats are pinned to words, not seconds. "The truck enters at *delivery truck*" stays true when you change the voice, the speed or your own recording.

| Folder | Contents |
|---|---|
| `src/core/catalog.ts` | Every character, pose, prop, diagram, background and sound. Claude's instructions are generated from it |
| `src/characters`, `src/components` | Artwork and Remotion components (`StickmanWalking`, `DiagramAnimation`, `CameraZoom`, ...) |
| `src/video-editor`, `src/subtitles`, `src/thumbnail` | Plain-English editing, captions, thumbnails |
| `src/cli`, `src/dashboard` | The two ways to use it. Both call `src/studio.ts` |
| `config/studio.json` | Model and voice for each character |
| `projects/<id>` | `project.json`, `script.md`, clips, audio, `history/`, `final.mp4` |

To add a prop, draw it in `src/components/Props.tsx` and describe it in `catalog.ts`. Claude can use it from then on. `npm run studio` opens Remotion Studio with sheets of every pose, face, costume and prop.

```bash
npm test
```
```bash
npm run typecheck
```

## Before you publish

Go through [the publishing rules](PUBLISHING.md) for every video: AI disclosure, watermarks, voice licenses, plagiarism and YouTube policies. The studio asks you to confirm each one before it approves a video, and it reads the list from that file, so you can edit the rules there. From a script, use `npm run approve -- --rules-checked` once you have gone through them.

## Good to know

- Read `script.md` before you publish. The fact-check catches a lot, but it is still an AI reading web pages, and it can miss things. Open the links for anything that matters.
- A 60-second Short takes a few minutes to write, and rendering runs at roughly half to full speed of playback on four cores. Later renders only redraw what changed.
- Without Claude you can still make a rough draft from a source file, use the sample, change settings and render. New topics and scene rewrites need Claude.
- [Remotion](https://remotion.dev/license) is free for individuals and small companies; larger companies need a licence.
