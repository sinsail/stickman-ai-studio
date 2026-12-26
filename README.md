# Stickman AI Studio

Type a topic and get a finished stickman explainer video: script, voice, animation, music, subtitles and thumbnails. It runs on your own computer, and nothing is ever published for you.

![A video thumbnail made by the studio](docs/example.jpg)

## Install everything on Windows

Open **Command Prompt**, paste this one line and press Enter:

```bat
winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements & set "PATH=%PATH%;%ProgramFiles%\Git\cmd" & cd /d "%USERPROFILE%" & (git -C stickman-ai-studio pull --ff-only || git clone https://github.com/sinsail/stickman-ai-studio.git) & stickman-ai-studio\install.bat
```

It installs Git, Node.js, FFmpeg, Claude Code, the free voices and voice copying, signs you in to Claude, and opens the studio. It needs about 3 GB of free space and takes a while. If Windows asks for permission, say yes. You can run the same line again to update, or to carry on if it stopped.

**After that**, open the `stickman-ai-studio` folder in your user folder and double-click **Start Studio (Windows)**.

<details>
<summary>Mac or Linux</summary>

On a Mac with [Homebrew](https://brew.sh):

```bash
brew install git node ffmpeg && git clone https://github.com/sinsail/stickman-ai-studio.git && cd stickman-ai-studio && ./start.command all
```

On Linux, install Git, Node 20 or newer and FFmpeg first, then run the part from `git clone`. Scripts need [Claude Code](https://code.claude.com/docs/en/setup). Next time, run `./start.command`.

</details>

## Make a video

1. Type a topic and press **Make the video**.
2. Pick one of three angles and five titles.
3. Watch the preview. To change something, say it in plain English: "make the opening funnier".
4. Press **Render final video**, watch it, then upload it yourself.

## What it can do

- **Find topics** people are searching for now, for the age group you choose
- **Write scripts** with a strong opening line, and show where each fact came from
- **Speak** with free voices, or a free copy of your own voice
- **Make** Shorts and long videos, up to 20 minutes
- **Prepare** titles, tags, a description and three thumbnails
- **Learn** from your YouTube numbers

You need a Claude account that includes Claude Code, or a Claude API key. ElevenLabs is optional.

## More

- [Full guide](docs/GUIDE.md): every feature, every command, keys and how it works
- [Before you publish](PUBLISHING.md): AI disclosure, voice permission and YouTube's rules
- Something wrong? Open **Setup** in the studio, or run `npm run doctor`, to see what is missing

Made with [Remotion](https://remotion.dev/license) (free for individuals and small companies), [Chatterbox](https://github.com/resemble-ai/chatterbox) and Kokoro voices.
