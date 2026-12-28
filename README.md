<p align="center">
  <a href="https://imagine-art.github.io/OpenHeyGen/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-on-dark.svg">
      <img src="docs/brand/logo-on-light.svg" alt="OpenHeyGen" width="330">
    </picture>
  </a>
</p>

<h1 align="center">OpenHeyGen: The Free, Open-Source Alternative to HeyGen</h1>

<div align="center">

[![Launch Free Studio](https://img.shields.io/badge/Try_Free_Now-Live_Web_Studio-00C3FF?style=flat-square&labelColor=0D1017)](https://imagine-art.github.io/OpenHeyGen/)
[![100% Free Forever](https://img.shields.io/badge/Price-%240_Forever-00E8A8?style=flat-square&labelColor=0D1017)](#openheygen-vs-heygen-why-pay-29-to-149month)
[![Open Source Apache-2.0](https://img.shields.io/badge/Open_Source-Apache_2.0-8A6CFF?style=flat-square&labelColor=0D1017)](LICENSE)
[![Browser, Local or Any API](https://img.shields.io/badge/Run-Browser_%7C_Local_%7C_Any_API-00C3FF?style=flat-square&labelColor=0D1017)](#run-it-free-in-your-browser-on-your-computer-or-with-any-api-key)
[![Discord](https://img.shields.io/badge/Discord-Join_Community-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/ETFn9MzWvG)

</div>

<p align="center">
  <strong>We open-sourced the entire AI avatar video studio. It is live right now, and it is completely free.</strong><br>
  Create realistic talking AI avatar videos, build multi-scene scripts with Video Agent, add word-by-word captions, and translate videos into new languages. No monthly subscription, no 3-video cap, and no watermarks.
</p>

<p align="center">
  <a href="https://imagine-art.github.io/OpenHeyGen/"><strong>Open the Free Studio Now →</strong></a> ·
  <a href="#the-whole-heygen-workflow-open-sourced">Full Platform Features</a> ·
  <a href="#openheygen-vs-heygen-why-pay-29-to-149month">Free vs. Paid</a> ·
  <a href="#try-openheygen-right-now">Quick Start</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <a href="https://imagine-art.github.io/OpenHeyGen/">
    <img src="docs/brand/hero-banner.webp" alt="OpenHeyGen: The entire HeyGen studio, open-sourced and free forever." width="100%">
  </a>
</p>

---

## The Whole HeyGen Workflow, Open-Sourced

HeyGen is famous for turning scripts into polished presenter videos with AI Avatars, Video Agent, a multi-scene AI Studio, voice narration, captions, and multi-language translation. **OpenHeyGen brings that entire AI avatar video platform into the open**, ready to use in your browser right now for free:

- **AI Avatars & Talking Photos:** Turn any presenter photo (with permission) and script or voice recording into a talking video with lip-sync.
- **Video Agent (Script to Storyboard):** Paste a product update, lesson, ad brief, or welcome message and automatically break it into editable scenes.
- **Full 8-Panel AI Video Studio:** Drag, resize, and snap scenes with dedicated panels for Avatar, AI Tools, Media, Elements, Music, Captions, Templates, and Layers.
- **Brand glossary:** In **Brand → Glossary**, add a pronunciation for all languages or a specific language. Studio uses the translated script’s language first, then the voice’s language. Pronunciations change the spoken text while captions keep the script spelling. Studio estimates word timing for these scenes. Automatic translation keeps protected terms as written and applies saved translations before review.
- **Word-Highlighted Captions & SRT Export:** Style animated subtitles that highlight every spoken word, or download clean `.srt` caption files.
- **AI Video Translation & Brand Kits:** Translate a full project into another language with proofreading, keep your brand colors and fonts saved, and export portable project backups anytime.
- **Built-In Privacy & Consent:** Your portraits and voice clips stay under your control, image metadata is stripped automatically, and you always see what runs locally vs. what calls an API before anything is sent.

<p align="center">
  <img src="docs/brand/showcase.webp" alt="OpenHeyGen showcase: AI Avatars, Video Agent and Ads, 175+ Language Translation, free in browser, locally, or with any API key." width="100%">
</p>

---

## OpenHeyGen vs. HeyGen: Why Pay $29 to $149+/Month?

| Feature | HeyGen (Paid SaaS) | **OpenHeyGen (Free & Open Source)** |
| :--- | :--- | :--- |
| **Monthly cost** | Free plan caps at 3 watermarked 1-min videos; Creator $29/mo, Pro $49/mo, Business $149/mo | **$0/month forever** (Apache-2.0 open source) |
| **Watermarks** | Watermarked on free tier | **No platform watermarks** |
| **Use in your browser** | Account & credits required | **[Live web studio](https://imagine-art.github.io/OpenHeyGen/), no signup needed** |
| **Run locally on your computer** | Cloud only | **Included local runner for your own speech & lip-sync models** |
| **Choice of AI models** | Locked to HeyGen's models & credit rates | **Plug in ImagineArt, fal, ElevenLabs, OpenAI, or local models** |
| **Own & customize the platform** | Closed source | **100% open source. Fork, self-host, or white-label in 1 file** |

---

## Run It Free in Your Browser, on Your Computer, or With Any API Key

| Mode | What You Get | Price |
| :--- | :--- | :--- |
| **1. In Your Browser (Live Now)** | Full multi-scene AI Studio, Video Agent, recorded or uploaded audio over portraits, styled word captions, SRT, and video export. No signup, no API key. | **100% Free** |
| **2. On Your Own Computer** | Run local text-to-speech (including built-in macOS voices) and talking-photo lip-sync model plugins privately on your own hardware using the built-in local runner. | **100% Free** |
| **3. With Your Own API Key** | Connect ImagineArt, fal, ElevenLabs, or any OpenAI-compatible API directly. You see the estimated cost upfront and never pay a monthly platform markup. | **Raw provider cost only** |

Unchanged scenes reuse cached audio and video takes automatically, so fixing a caption or swapping background music never charges you again.

---

## Try OpenHeyGen Right Now

**Option 1 (Fastest):** 👉 **[Launch the free OpenHeyGen Web Studio](https://imagine-art.github.io/OpenHeyGen/)** directly in your browser.

**Option 2 (Run on your own computer with Node.js 22.18+ and local models):**

```bash
git clone https://github.com/imagine-art/OpenHeyGen.git
cd OpenHeyGen
npm ci
npm run local
```

Open `http://127.0.0.1:7717` in your browser, go to **AI sources → Local runner**, and paste the token shown in your terminal.

---

## FAQ

**Is OpenHeyGen really completely free?**
Yes. OpenHeyGen is 100% open source under the Apache-2.0 license. There is no subscription, no seat limit, and no credit paywall. Using the browser studio or running local models on your own computer costs $0. If you choose to connect a third-party cloud API like ImagineArt, fal, or ElevenLabs, you simply use your own API key directly.

**Can I use OpenHeyGen right now without installing anything?**
Yes. Open [imagine-art.github.io/OpenHeyGen](https://imagine-art.github.io/OpenHeyGen/) and start building videos immediately in your browser.

**Can I run local AI voice and talking-avatar models offline?**
Yes. Run `npm run local` to start the built-in local plugin runner on your machine and connect any local CLI or HTTP speech and lip-sync model.

**Can I rebrand or self-host OpenHeyGen for my team or product?**
Yes. OpenHeyGen is licensed under Apache-2.0 and lets you rename the entire studio in a single file ([`packages/ui-theme/src/brand.ts`](packages/ui-theme/src/brand.ts)).

<details>
<summary>For developers (dev server, architecture, tests &amp; brand kit)</summary>

- **Dev server:** `npm run dev` (`http://127.0.0.1:5183`)
- **Local runner docs:** [`apps/runner/README.md`](apps/runner/README.md)
- **What is left to build & contributing:** [`docs/todo.md`](docs/todo.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md)
- **Verification:** `npm run check` and `npm test -w @openheygen/runner`
- **Architecture, providers & notices:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`docs/architecture/stages-and-providers.md`](docs/architecture/stages-and-providers.md) · [`third-party-notices.txt`](apps/web/public/third-party-notices.txt)
- **Brand kit & social preview:** [`docs/brand/README.md`](docs/brand/README.md)

</details>

---

<p align="center">
  Part of the <strong><a href="https://oss.imagine.art">ImagineArt Open-Source Ecosystem</a></strong>:
  <a href="https://github.com/imagine-art/OpenHeyGen"><strong>OpenHeyGen</strong></a> ·
  <a href="https://github.com/imagine-art/OpenHiggsfield">OpenHiggsfield</a> ·
  <a href="https://github.com/imagine-art/OpenKrea">OpenKrea</a> ·
  <a href="https://github.com/imagine-art/OpenFal">OpenFal</a> ·
  <a href="https://github.com/imagine-art/CreativeWorkshop-for-Agents">CreativeWorkshop</a>
</p>

<p align="center">
  <sub>Licensed under <a href="LICENSE">Apache-2.0</a>. Independent open-source project by ImagineArt, not affiliated with HeyGen.</sub>
</p>
