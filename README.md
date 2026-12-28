# Stickman AI Studio

Type a topic and get a finished stickman explainer video: script, voice, animation, music, subtitles and thumbnails. It runs on your own computer, and you decide what goes online.

![A video thumbnail made by the studio](docs/example.jpg)

## Install everything on Windows

Open **Command Prompt**, paste this one line and press Enter:

```bat
winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements & set "PATH=%PATH%;%ProgramFiles%\Git\cmd" & cd /d "%USERPROFILE%" & (git -C stickman-ai-studio checkout -q package-lock.json & git -C stickman-ai-studio pull --ff-only || git clone https://github.com/sinsail/stickman-ai-studio.git) & stickman-ai-studio\install.bat
```

It installs Git, Node.js, FFmpeg, Claude Code, the free voices and voice copying, signs you in to Claude, and opens the studio. It needs about 3 GB of free space and takes a while. If Windows asks for permission, say yes. You can run the same line again to update, or to carry on if it stopped.

<details>
<summary>Mac or Linux</summary>

On a Mac with [Homebrew](https://brew.sh):

```bash
brew install git node ffmpeg && git clone https://github.com/sinsail/stickman-ai-studio.git && cd stickman-ai-studio && ./start.command all
```

On Linux, install Git, Node 20 or newer and FFmpeg first, then run the part from `git clone`. Scripts need [Claude Code](https://code.claude.com/docs/en/setup). After that, start it with `./start.command` or `npm start`.

</details>

## Start the app

**The first time**, if you did not use the one line above:

```bash
git clone https://github.com/sinsail/stickman-ai-studio.git
cd stickman-ai-studio
npm install
npm run setup -- --all
npm start
```

This needs [Git](https://git-scm.com), [Node.js](https://nodejs.org) 20 or newer, [FFmpeg](https://ffmpeg.org) and [Claude Code](https://code.claude.com/docs/en/setup) on your computer. The one line installs them for you.

**Every time after that:**

```bash
cd stickman-ai-studio
npm start
```

Or double-click **Start Studio (Windows)** in the folder (`start.command` on a Mac).

The app opens in your browser at [localhost:4321](http://localhost:4321). Keep the black window open while you use it. To stop, press **Ctrl+C** in that window or close it. Your videos are saved in the `projects` folder.

Other useful commands, in the same folder:

| I want to | Do this |
|---|---|
| Start the app | `npm start` |
| Open it again after closing the browser tab | Go to `localhost:4321` |
| Update to the newest version | Paste the install line again, or `git pull` and `npm install` |
| See what is missing or not working | `npm run doctor` |
| Install voices that are missing | `npm run setup -- --all` |
| Fix “another program is using port 4321” | Put `PORT=4400` in the `.env` file and start again |

## Make a video

1. Type a topic and press **Make the video**.
2. Pick one of three angles and five titles.
3. Watch the preview. To change something, say it in plain English: "make the opening funnier".
4. Press **Render final video**, watch it, and approve it.
5. Upload it yourself, or [connect your channels](docs/UPLOADING.md) and let the studio send it.

## What it can do

| Part | Features |
|---|---|
| **Ideas** | Finds topics people are searching for now, by age group and country. Offers three angles and five titles before anything is made |
| **Script** | Follows your own rules, channel and writing style. Opens with one strong line, and gives you two other hooks to choose from |
| **Fact check** | Compares every statement with its source, shows the proof, and lists what it could not prove |
| **Attention check** | A first-time viewer marks dull or confusing scenes, and those are rewritten |
| **Voices** | Free voices, two lifelike narrators, a free copy of your own voice, your own recording, or ElevenLabs |
| **Languages** | English and Nepali. The script, voice, subtitles and on-screen words are all in the language you choose |
| **Animation** | 8 characters, over 130 props, 23 backgrounds and 15 kinds of diagram, all timed to the spoken words |
| **Sound** | Built-in music and soft sound effects, or your own files |
| **Editing** | Change anything in plain English, or scene by scene. Every version is kept, so you can always go back |
| **Formats** | Shorts of 30 or 60 seconds, and long videos of 1 to 20 minutes. Two Shorts are suggested for every long video |
| **Publishing** | Three thumbnails, titles, a description, tags and subtitle files |
| **Uploading** | YouTube, Facebook, Instagram and TikTok, on as many accounts as you like, with or without your approval. Not tried with real accounts yet |
| **Quality check** | Checks timing, subtitles, sound, picture and playback after every render |
| **Results** | Learns from your YouTube numbers |

The checks miss things. Watch every video yourself before the public sees it.

## What it uses

| Tool | For | Cost |
|---|---|---|
| [Claude Code](https://code.claude.com/docs/en/setup) or the Claude API | Ideas, scripts, scenes, checks and edits | A Claude account that includes Claude Code, or an API key |
| [Remotion](https://remotion.dev/license) | Drawing the animation | Free for individuals and small companies |
| [FFmpeg](https://ffmpeg.org) | Joining picture and sound | Free |
| Kokoro | The standard voices | Free, on your computer |
| [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) | The lifelike narrators | Free, on your computer. 6 GB download |
| [Chatterbox](https://github.com/resemble-ai/chatterbox) | Copying your voice | Free, on your computer |
| [Piper voices](https://github.com/OHF-Voice/piper1-gpl) and Omnilingual ASR | Speaking and timing Nepali | Free, on your computer. 430 MB download |
| Whisper and NeMo speech models | Timing each word and checking what was said | Free, on your computer |
| ElevenLabs | Other voices, music and sounds | Optional, paid |

## More

- [Full guide](docs/GUIDE.md): every feature, command and setting, and how it works
- [Uploading](docs/UPLOADING.md): connect YouTube, Facebook, Instagram and TikTok
- [Before you publish](PUBLISHING.md): AI disclosure, voice permission and YouTube's rules
