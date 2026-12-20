<div align="center">
  <img src="docs/logo-rounded.svg" width="96" height="96" alt="wcode logo" />

  <h1>wcode</h1>
  <p>apple's xcode ide recreated for windows.</p>

  <p>
    <a href="https://github.com/protectionary/wcode/stargazers">
      <img src="https://img.shields.io/github/stars/protectionary/wcode?style=flat&color=0a84ff" alt="GitHub Stars" />
    </a>
    <a href="https://github.com/protectionary/wcode/releases/latest">
      <img src="https://img.shields.io/github/v/release/protectionary/wcode?style=flat&color=30d158&label=release" alt="Latest Release" />
    </a>
    <a href="https://github.com/protectionary/wcode/releases">
      <img src="https://img.shields.io/github/downloads/protectionary/wcode/total?style=flat&color=8e8e93" alt="Downloads" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-GPL--3.0--only-orange?style=flat" alt="License" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%20x64-0078d4?style=flat" alt="Platform Windows x64" />
  </p>

  <blockquote>still in beta please dont be angry :sob:</blockquote>

  <br />

  <img src="docs/screenshot.png" alt="wcode" width="100%" />
</div>

<br />

## install

grab the latest `wcode_*_x64-setup.exe` from [releases](https://github.com/protectionary/wcode/releases/latest) and run it.

the installer isnt signed so windows smartscreen will probably pop up. just click **more info -> run anyway**.

## run

```bash
npm install
npm run tauri dev
```

## build

```bash
npm run tauri build
```

## what's in it

- xcode-style layout with acrylic/mica glass sidebar, floating toolbar, and dark/light themes
- codemirror 6 editor with tabs, split panes, jump bar, and git diff review
- built-in agent chat in the sidebar (acp, openai-compatible, gemini) with model & effort pickers
- file / history / quick help / workspace inspector on the right
- bottom console + process state panel
- settings window (`ctrl+,`) with theme presets, fonts, and providers

## why?

idk i just used renzyx's wacos way too much and any other ide is just not doing it for me.

## copyright

wcode. made with <3 by kenny

not affiliated with, partnered with, or endorsed by apple inc. xcode is a trademark of apple inc.

## what's this

**in my opinion it works best with [WacOS](https://github.com/renzyxreal/WacOS) (by renzyxreal)**

## license

[GPL-3.0-only](LICENSE)
