# Framepath Studio

[See the interactive demo](https://framepath-studio-916e5a81.base44.app) · [Sales page source](site/README.md)

Plan a camera move in 3D, make a reference clip, and edit the result on a timeline. Framepath runs a local server on your Mac and opens in Chrome. This is the **0.1.0 Mac source preview**.

## Install

Use an Apple silicon Mac, Google Chrome, [Node.js 24 with npm](https://nodejs.org/), Python 3 and Apple's Command Line Tools. If you need the Apple tools, run `xcode-select --install` and finish the installer first.

Download the ZIP and unzip it. In Terminal, type `cd `, drag the extracted folder into Terminal and press Return. Review the scripts, then run the following in that folder.

```sh
zsh "Install Framepath.command"
npm start
```

The first command installs dependencies from the lockfile, downloads and builds the video tools, compiles the native helpers and runs tests. Leave time for the first build. This is a source distribution, with no signed installer. Open [Framepath](http://127.0.0.1:4317/) in Chrome once the server is running. Keep Terminal open. Press Control-C to stop it. For later sessions run `npm start` in the same folder.

Media and projects default to `~/Movies/Framepath Studio`. To choose your own location, supply a dedicated absolute folder path as the first argument to the install command. A synced folder is optional. Keep it separate from the source code. Back up your media and project files before editing.

## Make your first shot

1. Open **3D Stage**, place an object, select a camera move and play the shot.
2. Render a short take and add it to your timeline. Import your own footage, split a clip and export an MP4.
3. For optional speech tools, run `zsh scripts/whisper.sh` with Python 3 and pip available. A speech model downloads on first use.

## Optional connections

Manual editing and blocking run locally. Director uses your own connected assistant. See Settings for the local MCP configuration. The phone camera works over a trusted local network and needs device permissions. AI generation needs a separate provider account and may cost credits. Check what you are sending before submitting media to any provider. No API keys, example projects, hosted editor access, payment or AI credits are bundled.

Install dependencies only from sources you trust. Keep the local editor private. Do not expose its ports to the internet or commit your studio folder, credentials or .local directory.

## Development

Use `npm run dev` for the development server after installing the tools. Use `npm test` to run the suite. The video build scripts fetch third-party projects under their own licenses. Review `scripts/codecs.sh` and `scripts/whisper.sh` before building or redistributing compiled tools.
