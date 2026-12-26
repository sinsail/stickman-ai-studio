# Stickman AI Studio

Type a topic. Get an animated stickman explainer video with narration, sound effects, music, subtitles and thumbnails. Change it by saying what you want.

```bash
npm run video -- --topic "Explain how ChatGPT actually works."
```

## Start on Windows

1. Install [Git](https://git-scm.com) if you do not have it, open Command Prompt and get the studio:
```bash
git clone https://github.com/sinsail/stickman-ai-studio.git
```
2. Open the `stickman-ai-studio` folder and double-click **Start Studio (Windows)**. It offers to install Node.js and FFmpeg if they are missing, gets itself ready, and opens the studio in your browser.
3. In the studio, open **Setup** and press **Install voices**.
4. Connect Claude, which writes the scripts. Install Claude Code from Command Prompt, run `claude` once to sign in, then press **Check again** in Setup:
```bash
winget install Anthropic.ClaudeCode
```

Next time, just double-click the start file. After `git pull` it updates itself.

## Start on a Mac or Linux

Install Node 20 or newer and FFmpeg (`brew install ffmpeg` or `sudo apt install ffmpeg`), clone the repository, then double-click `start.command` or run it:

```bash
./start.command
```

Everything the start file does can also be done by hand: `npm ci`, `npm run setup`, `npm start`. `npm run doctor` shows what is connected.

## Keys

Paste keys in **Setup**, or copy `.env.example` to `.env`. They are saved only in `.env`, never in a project or a log, and never shown again.

| Key | What it is for |
|---|---|
| None | Claude Code writes, free voices on your computer speak, built-in music plays |
| `ANTHROPIC_API_KEY` | Write with the Claude API instead of Claude Code |
| `ELEVENLABS_API_KEY` | ElevenLabs voices, and optionally its music and sound effects |

Instead of a Claude key you can sign in with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) and set `STUDIO_LLM=anthropic`. API requests turn on Claude's server-side fallback, so a declined request is retried on another model. The default API model needs 30-day data retention on your account; choose another with `STUDIO_MODEL`.

## Use the studio

Enter a topic, link or files, choose format and length, and press **Make the video**. You can stop at any time. If the connection drops or you reach a usage limit, the video waits under **Unfinished videos**, and **Carry on** continues without redoing what Claude already wrote.

**Not sure what to make?** Open **Find a trending topic**, choose an age group and country, and get five ideas from Google's rising searches, YouTube's search suggestions and a web search for what is popular on social media. Each idea links to its evidence. Nobody can promise that a video goes viral, and the studio does not pretend to.

**Age group** changes the words, examples, jokes and limits: Kids, Teens, Young adults, Adults, 45+ or Everyone. **Your own take** puts your opinion or story at the centre of the script. It is what separates your video from one made by a prompt alone.

**Every video starts with a pitch.** The studio researches the topic, then shows three angles (each with its format and the one question it answers), five titles, its own pick and the main sources. Then it stops. Nothing is made until you choose an angle and a title.

The script then goes through a final checklist: does the first line match the title, is the answer held back at the start but fully given later, is there a new question in the middle, does every fact have a source, is any claim stronger than its evidence. What fails is repaired. What could not be repaired, and every claim without a source (`[UNVERIFIED]`), is listed for you under **Checks**. **Publish → Full package** has it all in one document, from title to sources, and two Shorts you can turn into videos with one click.

**My style** goes into every pitch, script, edit and title:

- **My channel.** Name, topics, audience, and who hosts. Until you fill these in, the narrator stays neutral.
- **Script rules.** The channel guide: formats, research, titles, thumbnails, hook, structure and safety. Change it as you like.
- **The opening line** is always one short sentence that works with the sound off. It is shown as a large subtitle with its key words highlighted.
- **My voice.** Give it something you wrote, even a whole book, and the narrator talks the way you do. The writing goes to Claude once and is not kept; only a short description of your style is saved. Use only your own writing.

It is all kept in `my-style/`, which is never committed.

**Results** is where you copy in three numbers from YouTube Studio: click-through rate, still watching at 30 seconds, and average viewed. The studio compares each video with others of similar length and says what to work on, and the next pitch takes the numbers into account. It does not judge until there are at least three similar videos to compare with.

Then, in the video:

- **Edit**: say what to change, or switch to one of the other two opening hooks.
- **Under the player**: play one scene, type new words, move, copy or delete it, or ask for a different version.
- **Look**: style, subtitles, speed, narrator, your own voice recording, music.
- **Publish**: thumbnails, three titles, tags and hashtags based on what people type into YouTube, and a description with chapters, sources and an AI disclosure, ready to paste.
- **Checks** and **Versions**: quality results, and every earlier version one click away.
- **Render final video**, watch it, download it, approve it.

Deleting a video moves it to `projects/.trash`. The studio answers only your own computer.

## Use the command line

| Command | What it does |
|---|---|
| `npm run video -- --topic "How AI Actually Works"` | Research, script, scenes, voice, preview, thumbnails |
| `npm run video -- --url "https://example.com/article"` | The same, from an article |
| `npm run video -- --source paper.pdf --duration 5m` | From PDF, DOCX, Markdown, HTML or text |
| `npm run video -- --sample` | A finished example, no Claude needed |
| `npm run ideas -- --niche "space" --country US --age teens` | What people are curious about now |
| `npm run style -- --file my-writing.docx` | Learn your voice. Without a file: show your rules and voice |
| `npm run video -- --pick 2 --title 1` | Choose from the last pitch (`--pick best` lets the studio choose) |
| `npm run results` | What your YouTube numbers say |
| `npm run titles` | New titles, description, tags and hashtags |
| `npm run edit -- "Make the opening more interesting"` | Change it in plain English |
| `npm run scene -- --id 4` | Draw one scene |
| `npm run scene -- --id 4 --regenerate -i "use a kitchen"` | New version of one scene |
| `npm run preview` / `npm run render` | Half-size preview / full-size final video |
| `npm run subtitles` | SRT and VTT files |
| `npm run thumbnail` | Three thumbnails (`-- --new` for new ideas) |
| `npm run voice -- --file me.wav` | Use your own narration (`--id 4` for one scene, `--clear` to go back) |
| `npm run qc` | Quality check |
| `npm run approve` | Copy the finished video to `renders/` |
| `npm run undo` / `redo` / `history` / `restore -- 3` | Every change is a version |
| `npm run resume` | Carry on with a video that stopped halfway |
| `npm run projects` | List projects. Add `--project <id>` to any command |

Options for `video`: `--duration 30s|60s|3m|5m|8m|10m|15m|20m` (8 minutes unless you say otherwise), `--format short|long`, `--age everyone|kids|teens|young-adults|adults|older`, `--take "your own opinion"`, `--audience`, `--tone`, `--complexity simple|medium|deep`, `--style classic|notebook|pastel|bold`, `--voice bella|sarah|michael|george|...`, `--final`, `--no-render`.

Nothing is ever published. `approve` refuses to run until the final file matches the current project, and only copies a file on your computer.

## Edit in plain English

> Make the opening hook more dramatic
> Add more humor to the first 30 seconds
> Replace scene 4 with a better visual analogy
> Add a funny reaction after the second explanation
> Increase the subtitle size

Claude picks the scenes your request is about, and only those are rewritten, re-voiced and redrawn. Requests about the whole look ("make the animation faster", "make the background simpler") are settings: instant, no Claude needed, but every scene has to be redrawn because every picture changes.

## Your own voice, music and sounds

- **A free copy of your voice**: on the **Setup** page, read a short passage aloud and press **Make my voice**. The first time it downloads about 730 MB. Then choose **My own voice** under Narrator, and it reads every script. It runs on your computer with [Chatterbox Turbo](https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX), needs no graphics card, and your recording stays in `my-style/`, which is never committed. Narration takes about twice as long as the finished speech, and the studio listens to every line and speaks it again if words went missing. English only. Copy only your own voice, or one whose owner said yes.
- **Reading it yourself**: record the whole script (`projects/<id>/script.md`) in one take. It is cut into scenes and every word is timed, so animation and subtitles follow you. English only.
- **Music**: choose a file under **Look**, or put `assets/music/playful.mp3` (any mood name) for all videos.
- **Sound effects**: `assets/sounds/pop.mp3` replaces the built-in `pop`. Names are in `src/core/catalog.ts`.

Use only audio you have the rights to.

## How it works

```
topic / link / files
  research         facts, each marked: from a source, from the web, or general knowledge
  scriptwriter     three hooks, narration, scene plan        <- storytelling: pacing and hook rules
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
| `src/setup` | What is installed, installing voices, saving keys |
| `src/cli`, `src/dashboard` | The two ways to use it. Both call `src/studio.ts` |
| `config/studio.json` | Model and voice for each character |
| `projects/<id>` | `project.json`, `script.md`, clips, audio, `history/`, `final.mp4` |

To add a prop, draw it in `src/components/Props.tsx` and describe it in `catalog.ts`. Claude can use it from then on. `npm run studio` opens Remotion Studio with sheets of every pose, face, costume and prop.

Before committing, run every check (types, lint, format, tests):

```bash
npm run check
```

GitHub runs the same checks on Linux and Windows after each push. The **Test** workflow can also be started by hand from the Actions tab; it then sets the studio up on a new Windows machine and renders a whole video there.

## Before you publish

Go through [the publishing rules](PUBLISHING.md) for every video: AI disclosure, watermarks, voice licenses, plagiarism and YouTube policies.

## Good to know

- To suggest ideas, titles and tags, the studio sends the channel subject, topic and working title to Google's public search suggestions. Nothing else goes there.
- Read `script.md` before you publish. Facts are labelled by where they came from, but nobody has checked them for you.
- A 60-second Short takes a few minutes to write, and rendering runs at roughly half to full speed of playback on four cores. Later renders only redraw what changed.
- Without Claude you can still make a rough draft from a source file, use the sample, change settings and render. New topics and scene rewrites need Claude.
- [Chatterbox](https://github.com/resemble-ai/chatterbox), used to copy your voice, is MIT licensed. The version used here does not add Resemble AI's inaudible watermark.
- [Remotion](https://remotion.dev/license) is free for individuals and small companies; larger companies need a licence.
