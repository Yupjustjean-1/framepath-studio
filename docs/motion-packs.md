# Motion graphics in Framepath

Open **Edit → Motion**. **Titles** includes Write-on and Launch. **Template library** offers 27 editable graphics in four themes. Pick a layout, replace the example copy and values, drag the time slider and try **Play with sound**. The camera push and synthesized stereo effects can be switched off independently. **Append to timeline** renders a local MP4 and places it on V1. Use Undo to remove it. The source fields are editable before rendering. An appended MP4 is a rendered clip.

Try asking Director to “Make a bar chart called Shots per day. Monday 5, Tuesday 8, Wednesday 11, Thursday 7, Friday 12. Use bold geometry.” Check the preview and numbers before appending. For bar and line charts, use matching lists of 3–7 labels and nonnegative values separated by commas. Keep labels short. Chapter title and Donut progress switch to a native portrait layout for 9:16. Other library templates preserve the wide design with padding when the project ratio differs. The seven title styles adapt to the project shape.

## Source guide

[CookstarCode’s Short](https://youtube.com/shorts/Dx6c5isxnN0) covers these ten repositories. [Pinned source revisions](motion-sources.json) record the versions reviewed. The Mac app includes the built-in graphics described above. The agent tools are separate project installations and are optional for the editor.

| Project | Use in Framepath |
| --- | --- |
| [ReelForge](https://github.com/gongnyang/reelforge) | Agent reference gallery with 31 motion fragments and a development CLI. |
| [Tegaki](https://github.com/gkurt/tegaki) | Write-on draws timed Caveat glyph strokes. Characters without stroke data use regular text. |
| [Animated Diagrams](https://github.com/omkamal/animated-diagrams-skill) | Animated SVG authoring skill and rendering tools. Use Three step flow or Cause chain for quick diagrams in the editor. |
| [Design Engineering](https://github.com/AgentsORG/design-engineering) | Motion and sound references. Framepath’s own cue generator maps the size and position of animated objects to pitch and stereo placement. |
| [Huashu Design](https://github.com/alchaincyf/huashu-design) | Camera and seekable animation recipes. Framepath adds an optional GSAP push to the template timeline. |
| [HyperFrames Student Kit](https://github.com/nateherkai/hyperframes-student-kit) | Existing editing skills, retake and silence workflows and card references. |
| [HyperFrames Motion Library](https://github.com/nutllwhy/hyperframes-motion-library) | Source of the 27 library templates and four themes. Framepath supplies English defaults, local GSAP, an isolated preview and video export. |
| [SaaS Motion Kit](https://github.com/tugrawork-creator/saas-motion-kit) | Reference-board and storyboard skills, theme data and variety audit. The editor flags a third consecutive use of the same layout. |
| [Product Launch Motion](https://github.com/AbubakrChan/product-launch-motion) | Agent guidance on launch pacing and cursor timing. Launch is a Framepath title with a moving pointer and click. |
| [Official HyperFrames plugin](https://github.com/openai/plugins/tree/main/plugins/hyperframes) | Five Codex skills, animation maps and contrast review. |

The bundled HTML templates retain the [upstream MIT notice](../vendor/motion/LICENSE). Framepath loads local copies of GSAP and the [Tegaki renderer](../vendor/motion/TEGAKI-LICENSE) with the [Caveat font](../vendor/motion/TEGAKI-FONTS.md). No external generation service is required for preview, sound synthesis or export.
