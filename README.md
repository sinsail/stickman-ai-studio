# Stickman AI Studio

Type a topic and get a finished stickman explainer video: script, voice, animation, music, subtitles and thumbnails. It runs on your own computer, and nothing goes online until you approve it.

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
4. Press **Render final video**, watch it, and approve it. Upload it yourself, or [connect your channels](docs/UPLOADING.md) and let the studio send it.

## What it can do

- **Find topics** people are searching for now, for the age group you choose
- **Write scripts** with a strong opening line
- **Check every script**: each statement is compared with its source, and a first-time viewer marks the dull parts, which are rewritten
- **Speak** with free voices, or a free copy of your own voice
- **Make** Shorts and long videos, up to 20 minutes
- **Prepare** titles, tags, a description and three thumbnails
- **Learn** from your YouTube numbers

You need a Claude account that includes Claude Code, or a Claude API key. ElevenLabs is optional.

## More

- [Full guide](docs/GUIDE.md): every feature, every command, keys and how it works
- [Uploading](docs/UPLOADING.md): connect YouTube, Facebook, Instagram and TikTok
- [Before you publish](PUBLISHING.md): AI disclosure, voice permission and YouTube's rules

Made with [Remotion](https://remotion.dev/license) (free for individuals and small companies), [Chatterbox](https://github.com/resemble-ai/chatterbox) and Kokoro voices.
