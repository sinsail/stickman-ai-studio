# The full guide

The short version is in the [README](../README.md).

- [Use the studio](#use-the-studio)
- [Use the command line](#use-the-command-line)
- [Edit in plain English](#edit-in-plain-english)
- [Your own voice, music and sounds](#your-own-voice-music-and-sounds)
- [Videos in Nepali](#videos-in-nepali)
- [The quality check](#the-quality-check)
- [How it works](#how-it-works)
- [Keys and settings](#keys-and-settings)
- [Good to know](#good-to-know)

## Use the studio

Enter a topic, link or files, choose format and length, and press **Make the video**. You can stop at any time. If the connection drops or you reach a usage limit, the video waits under **Unfinished videos**, and **Carry on** continues without redoing what Claude already wrote.

**Not sure what to make?** Open **Find a trending topic**, choose an age group and country, and get five ideas from Google's rising searches, YouTube's search suggestions and a web search for what is popular on social media. Each idea links to its evidence. Nobody can promise that a video goes viral, and the studio does not pretend to.

**Age group** changes the words, examples, jokes and limits: Kids, Teens, Young adults, Adults, 45+ or Everyone. **Your own take** puts your opinion or story at the centre of the script. It is what separates your video from one made by a prompt alone.

**Every video starts with a pitch.** The studio researches the topic, then shows three angles (each with its format and the one question it answers), five titles, its own pick and the main sources. Then it stops. Nothing is made until you choose an angle and a title.

The script then goes through a final checklist: does the first line match the title, is the answer held back at the start but fully given later, is there a new question in the middle, does every fact have a source, is any claim stronger than its evidence. What fails is repaired.

**Then two readers go through the finished words**, before anything is drawn:

- **A fact checker** opens the source pages again and compares every statement with them, also the ones the writer did not mark as facts. It has to copy the words that prove a statement, and the studio looks those words up on the page itself, so an invented source or quote does not count. What the sources do not settle is searched on the web.
- **A first-time viewer** knows only the title and the age group. Scene by scene, it says whether it would stay, where it got lost, and at the end what it learned.

Wrong, exaggerated, dull and confusing scenes are rewritten and read again. A new version is kept only if it has fewer mistakes or pulls harder. The results are under **Checks**: what is wrong, what could not be proven, the proof for the rest with a link, and where viewers may drift off. On a video you already have, press **Check the script** there. That changes nothing until you press **Rewrite the weak scenes**, and Undo brings the old words back.

Both readers are Claude. They catch a lot, but they can be wrong, and the viewer is an estimate, not a promise. Read what is listed as not proven yourself before you publish.

What could not be repaired is listed for you under **Checks**. **Publish → Full package** has it all in one document, from title to sources, and two Shorts you can turn into videos with one click.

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
- **Publish**: upload to your channels, thumbnails, three titles, tags and hashtags based on what people type into YouTube, and a description with chapters, sources and an AI disclosure, ready to paste.
- **Checks** and **Versions**: quality results, and every earlier version one click away.
- **Render final video**, watch it, download it, approve it.

**Upload to your channels** is on the **Setup** page. Connect YouTube, Facebook, Instagram or TikTok, with as many accounts as you like, and choose for each account when it gets your videos: only when you press Upload, after you approve, or as soon as a video is finished. [Uploading](UPLOADING.md) shows every step.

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
| `npm run voice -- --copy me.wav` | Copy your voice from about 15 seconds of speech, then use `--voice my-voice` |
| `npm run qc` | Quality check |
| `npm run review` | Compare the script with its sources and find where viewers drift off. Add `-- --fix` to rewrite those scenes |
| `npm run approve` | Approve the finished video and copy it to `renders/`. Accounts set to "after I approve" get it now |
| `npm run upload` | List your connected accounts |
| `npm run upload -- --to youtube --see private` | Send an approved video. `--see private`, `unlisted` or `public`; `--again` to send it twice |
| `npm run undo` / `redo` / `history` / `restore -- 3` | Every change is a version |
| `npm run resume` | Carry on with a video that stopped halfway |
| `npm run projects` | List projects. Add `--project <id>` to any command |
| `npm start` | Open the studio in your browser. `npm run dashboard` does not open the browser |
| `npm run setup` | Install the free voices. `-- --all` adds voice copying, `-- --lifelike` adds Aiden and Ryan, `-- --nepali` adds the Nepali voices |
| `npm run doctor` | See what is installed and what is missing |

Options for `video`: `--language en|ne`, `--duration 30s|60s|3m|5m|8m|10m|15m|20m` (8 minutes unless you say otherwise), `--format short|long`, `--age everyone|kids|teens|young-adults|adults|older`, `--take "your own opinion"`, `--audience`, `--tone`, `--complexity simple|medium|deep`, `--style classic|notebook|pastel|bold`, `--voice aiden|ryan|bella|sarah|michael|george|...`, `--final`, `--no-render`.

`approve` refuses to run until the final file matches the current project. `render` also uploads the video when an account is set to get videos without approval.

## Edit in plain English

> Make the opening hook more dramatic
> Add more humor to the first 30 seconds
> Replace scene 4 with a better visual analogy
> Add a funny reaction after the second explanation
> Increase the subtitle size

Claude picks the scenes your request is about, and only those are rewritten, re-voiced and redrawn. Requests about the whole look ("make the animation faster", "make the background simpler") are settings: instant, no Claude needed, but every scene has to be redrawn because every picture changes.

## Your own voice, music and sounds

- **A lifelike narrator**: press **Install the lifelike narrator** on the **Setup** page, or run `npm run setup -- --lifelike`. New videos then use **Aiden**, and **Ryan** is under Narrator too. They use [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS), which is free, runs on your computer and is told how each part should feel. It is a 6 GB download, wants 16 GB of memory, and is slow: from about as long as the finished speech on a fast processor to several times that on an ordinary laptop. The other characters get lifelike voices of their own at the same time, and **Say it differently** in the scene editor records a scene again with another reading.
- **A free copy of your voice**: on the **Setup** page, read a short passage aloud and press **Make my voice**. The first time it downloads about 730 MB. Then choose **My own voice** under Narrator, and it reads every script. It runs on your computer with [Chatterbox Turbo](https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX), needs no graphics card, and your recording stays in `my-style/`, which is never committed. Narration takes about twice as long as the finished speech, and the studio listens to every line and speaks it again if words went missing. English only. Copy only your own voice, or one whose owner said yes.
- **Reading it yourself**: record the whole script (`projects/<id>/script.md`) in one take. It is cut into scenes and every word is timed, so animation and subtitles follow you. English and Nepali.
- **Music**: choose a file under **Look**, or put `assets/music/playful.mp3` (any mood name) for all videos.
- **Sound effects** are kept few and soft: only falls, impacts, jokes and scene changes make a sound. The **Sound effects** slider on a video turns them up, down or off. `assets/sounds/thud.mp3` replaces the built-in `thud`. Names are in `src/core/catalog.ts`.

Use only audio you have the rights to.

## Videos in Nepali

1. On the **Setup** page, press **Install the Nepali voices**, or run `npm run setup -- --nepali`. It is a 430 MB download and free.
2. For a new video, choose **Nepali** under **Language**. In the terminal, add `--language ne`.

Type the topic in English or Nepali. The script, titles, description, subtitles and on-screen words are then written in Nepali. The three angles and the results under **Checks** stay in English. The language belongs to the video: to have the same topic in both languages, make two videos.

There are four narrators: **Sita**, **Maya** and **Asha** (women) and **Bikram** (a man). The other characters have Nepali voices too. They are simpler than the lifelike English narrators and sound more like a computer. Aiden, Ryan, ElevenLabs and the copy of your own voice speak English only, but you can **read a Nepali script yourself** and upload the recording under **Look**.

Claude writes good Nepali, but not perfect Nepali. Read the script, or ask someone who speaks it well, before you publish.

The voices are [Piper](https://github.com/OHF-Voice/piper1-gpl) models. Sita, Maya and Asha were made from [Google's Nepali recordings](http://www.openslr.org/43/), licensed CC BY-SA 4.0. Bikram was made from public-domain (CC0) recordings.

## The quality check

It runs by itself after every render, and with `npm run qc`. The results are under **Checks**.

| What | Checks |
|---|---|
| **Timing** | Scene lengths, narration, subtitles and animation all match the spoken words |
| **Picture** | Every prop, background and character exists, the size is right, and the file plays to the end without black or frozen parts |
| **Sound** | Loudness is right for YouTube, and a second speech model listens to whether every word was said |
| **Facts** | What the fact checker found wrong or could not prove |
| **Holds attention** | Scenes where the first-time viewer drifted off |

It does not see everything. A strange-looking picture or a badly said word can pass, so watch the whole video.

## How it works

```
topic / link / files
  research         facts, each marked: from a source, from the web, or general knowledge
  scriptwriter     three hooks, narration, scene plan        <- storytelling: pacing and hook rules
  scene-generator  each scene as JSON: characters, props, camera, beats pinned to spoken words
  storytelling     fact check against the real pages, a first-time viewer, repairs
  voiceover        speech, then the time of every word
  animation-engine scene JSON + word times = what is on screen at any instant
  audio            effects from the action, music from the mood, mastered to -14 LUFS
  render           one clip per scene, cached by content, joined by FFmpeg
  quality          timing, sync, assets, loudness, resolution, full playback
  publish          uploads to connected accounts, by the rule you set for each
```

Beats are pinned to words, not seconds. "The truck enters at *delivery truck*" stays true when you change the voice, the speed or your own recording.

| Folder | Contents |
|---|---|
| `src/core/catalog.ts` | Every character, pose, prop, diagram, background and sound. Claude's instructions are generated from it |
| `src/characters`, `src/components` | Artwork and Remotion components (`StickmanWalking`, `DiagramAnimation`, `CameraZoom`, ...) |
| `src/video-editor`, `src/subtitles`, `src/thumbnail` | Plain-English editing, captions, thumbnails |
| `src/research`, `src/scriptwriter`, `src/storytelling` | Ideas, sources, scripts, script rules, fact check, titles |
| `src/voiceover`, `src/audio` | Voices and word timing, music and sound effects |
| `src/render`, `src/quality` | Making the video file and checking it |
| `src/publish` | Signing in and uploading |
| `src/setup` | What is installed, installing voices, saving keys |
| `src/cli`, `src/dashboard` | The two ways to use it. Both call `src/studio.ts` |
| `config/script-rules.md` | The script rules every new studio starts with |
| `my-style/` | Your channel, rules, voice and connected accounts. Never committed |
| `config/studio.json` | Model and voice for each character |
| `projects/<id>` | `project.json`, `script.md`, clips, audio, `history/`, `final.mp4` |

To add a prop, draw it in `src/components/Props.tsx` and describe it in `catalog.ts`. Claude can use it from then on. `npm run studio` opens Remotion Studio with sheets of every pose, face, costume and prop.

Before committing, run every check (types, lint, format, tests):

```bash
npm run check
```

GitHub runs the same checks on Linux and Windows after each push. The **Test** workflow can also be started by hand from the Actions tab; it then sets the studio up on a new Windows machine and renders a whole video there.

## Keys and settings

Paste keys in **Setup**, or copy `.env.example` to `.env`. They are saved only in `.env`, never in a project or a log, and never shown again.

| Key | What it is for |
|---|---|
| None | Claude Code writes, free voices on your computer speak, built-in music plays |
| `ANTHROPIC_API_KEY` | Write with the Claude API instead of Claude Code |
| `ELEVENLABS_API_KEY` | ElevenLabs voices, and optionally its music and sound effects |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | Uploading to YouTube |
| `META_APP_ID`, `META_APP_SECRET` | Uploading to Facebook and Instagram. `META_LOGIN_CONFIG_ID` only for "Facebook Login for Business" |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | Uploading to TikTok |

Other settings for `.env`. You do not need any of them:

| Setting | What it does |
|---|---|
| `STUDIO_LLM` | Who writes: `auto`, `claude-code`, `anthropic` or `offline` |
| `STUDIO_MODEL`, `STUDIO_EFFORT` | Which Claude model, and how hard it thinks: `low`, `medium` or `high` |
| `STUDIO_AUDIO=elevenlabs` | Music and sound effects from ElevenLabs too. This costs credits |
| `ELEVENLABS_MODEL` | Another ElevenLabs voice model |
| `PORT` | Another address for the studio, such as `4400`. Redirect addresses for uploading change with it |
| `STUDIO_CONCURRENCY` | How many frames are drawn at once. Lower it if your computer struggles |
| `STUDIO_BROWSER` | The path of the Chrome that draws the frames |
| `STUDIO_PROJECTS_DIR`, `STUDIO_RENDERS_DIR`, `STUDIO_MODELS_DIR`, `STUDIO_STYLE_DIR` | Keep these folders somewhere else, such as a bigger disk |

Instead of a Claude key you can sign in with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) and set `STUDIO_LLM=anthropic`. API requests turn on Claude's server-side fallback, so a declined request is retried on another model. The default API model needs 30-day data retention on your account; choose another with `STUDIO_MODEL`.

## Good to know

- To suggest ideas, titles and tags, the studio sends the channel subject, topic and working title to Google's public search suggestions. Nothing else goes there.
- Read `script.md` before you publish. Claude has compared the facts with their sources, but it can be wrong, and no person has checked them.
- A 60-second Short takes a few minutes to write, and rendering runs at roughly half to full speed of playback on four cores. Later renders only redraw what changed.
- Without Claude you can still make a rough draft from a source file, use the sample, change settings and render. New topics and scene rewrites need Claude.
- [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS), the lifelike narrator, is Apache 2.0 licensed.
- [Chatterbox](https://github.com/resemble-ai/chatterbox), used to copy your voice, is MIT licensed. The version used here does not add Resemble AI's inaudible watermark.
- [Remotion](https://remotion.dev/license) is free for individuals and small companies; larger companies need a licence.
