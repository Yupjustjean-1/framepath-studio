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

## Direct with Astra and block with Sculta

**Recommended assistant — GPT-6.3 Astra in ChatGPT.** Framepath selects it automatically when the connected Codex session lists it. If unavailable, Director uses your Codex default. Claude Code, Gemini and local MCP control remain available.

1. In **3D Stage → Shots**, choose **Sculta example**, then load **Midnight Arcade** from the board. Play the four-second walk. The example adds a shot without replacing your current scene until you load it. In **Objects**, choose a shape under **Sculta · Set pieces** to add your own.
2. Try “Track the walker from two meters to the right and four meters in front. Keep the face in the upper third. Save a second shot without changing the timeline.” Ask Director to render and append the shot when ready.
3. In **Edit**, select a clip with sound. Move the playhead and check **Attach audio + frames**. Try “Listen for the first impact and split there. Add a note describing what changes on screen.” The checkbox applies to one request. It sends up to 12 seconds of source audio, with 24 time-matched images for a video. Source timings account for trims and playback speed. A library source without a matching selected cut starts at zero.
4. Check the result and undo or use Versions to restore the previous revision. Review paid generation separately.

This integration uses Codex local audio and sampled images, not a continuous video feed. For full-file video understanding, attach the original in a supported [ChatGPT or Codex conversation](https://help.openai.com/en/articles/6825453-chatgpt-release-notes). Availability depends on the account and client.

The stage uses Three.js for the live camera, phone preview, animation and export. Ten original solid meshes are prebuilt with the separate [Sculta 0.4.7 CLI](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7). The app needs no Sculta install or runtime process. The recipes live in `scripts/bake-sculta.mjs`. To rebuild after editing them, install the upstream CLI separately and run `SCULTA_BIN=/absolute/path/to/sculta node scripts/bake-sculta.mjs`, then run tests and rebuild. Sculta is GPL-3.0. The CLI and upstream source are excluded from this distribution.

Director, MCP and the local command share two camera and set operations. A `row` creates individually editable copies. A `follow` replaces the camera path with keys derived from the named actor’s current motion. Reapply it if you move the actor. Vectors use world meters with Y up. Read the live project and replace example IDs before applying.

```json
[
  {"op":"row","actor":{"shape":"arcade","pos":[0,0,0]},"step":[0,0,-4],"count":4},
  {"op":"follow","id":"walker","offset":[2,1.55,4],"aim":[0,1.1,0],"fov":38}
]
```

## Development

Use `npm run dev` for the development server after installing the tools. Use `npm test` to run the suite. The video build scripts fetch third-party projects under their own licenses. Review `scripts/codecs.sh` and `scripts/whisper.sh` before building or redistributing compiled tools.

## Location studio

In **3D Stage** or **Generate**, open **Location studio**. Connect ChatGPT in Studio settings. Image creation requires a signed-in Codex session with image generation available and counts against your plan’s image allowance.

- **Brief → 3D** creates an empty three-quarter location image and automatically uses that image to plan the set. Try “A courtyard with three arches on the left, a round window on the right and a limestone bench at sunset.”
- **Image → 3D** uses a project image or a new import. Choose a three-quarter view showing two sides of the space and a clear floor. ChatGPT estimates depth, lighting and camera position from the visible surfaces. Check the preview for missing objects and guessed dimensions. Pan or widen the shot, then select **Use 3D set**. The original image stays linked. Undo restores the previous stage.
- **3D → Image** renders a separate guide at the current stage time without the cast or screens. Choose a corner, check the framing and describe the materials or lighting. Generation saves an image to the project. **Link to stage** keeps it as reference. **Use image for 3D** starts another reconstruction. Your filming camera stays in place.

Director can open these views in response to a request or the shortcuts `/location`, `/location-build` and `/location-image` followed by notes. Review before generating. Location studio sends the brief and any chosen reference or rendered guide to ChatGPT. If a reconstruction fails after image creation, reuse the saved image in **Image → 3D**.

## Motion graphics

Open **Edit → Motion** for seven title styles, 27 editable templates and four visual themes. Director can prepare a chart or explainer from your text and numbers for approval. See the [motion guide and all ten source repositories](docs/motion-packs.md).
