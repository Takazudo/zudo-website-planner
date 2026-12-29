# Changelog

All notable changes to `@takazudo/zudo-website-planner` are documented in this file. The [changelog on the documentation site](https://zudo-website-planner.zudolab.dev/docs/changelog/) also covers the demo and the documentation.

## [Unreleased]

No unreleased changes yet.

## [0.2.3] - 2026-12-29

### Features

- Choose from 640 [page icons](https://zudo-website-planner.zudolab.dev/docs/reference/icons/), up from 240. Existing IDs still work and sitemap files need no migration ([#102](https://github.com/Takazudo/zudo-website-planner/pull/102)).

### Other Changes

- The exact `@takazudo/zfb` peer is now `10.2.1`. Upgrade `@takazudo/zfb-runtime` to the same version. Validation and builds load icons faster ([#102](https://github.com/Takazudo/zudo-website-planner/pull/102)).

## [0.2.2] - 2026-12-26

### Features

- `zudo-website-planner validate` reports every problem in one run, each with its location, instead of stopping at the first one. It also warns about icon IDs that do not exist and mistyped keys in `settings`, without changing the exit code ([#83](https://github.com/Takazudo/zudo-website-planner/issues/83), [Validation rules](https://zudo-website-planner.zudolab.dev/docs/reference/validation/#checks-only-the-cli-makes-warnings)).
- Errors say what to do next. A build names every project file it cannot use, and an unreadable `planner.config.json` is reported in one line ([#84](https://github.com/Takazudo/zudo-website-planner/issues/84), [Validation in the planner](https://zudo-website-planner.zudolab.dev/docs/reference/validation/#validation-in-the-planner)).

### Bug Fixes

- Text typed right after closing the command palette or another dialog over an open note is no longer lost ([#78](https://github.com/Takazudo/zudo-website-planner/issues/78)).
- Better support for assistive technology: the page details handle reports its size, headings follow in order, checklist items in notes have names, and gray text has more contrast in the light theme ([#85](https://github.com/Takazudo/zudo-website-planner/issues/85)).

### Other Changes

- The planner now uses ZFB 10.2.0, and the peer dependency is exactly `@takazudo/zfb` 10.2.0. Update `@takazudo/zfb` and `@takazudo/zfb-runtime` to 10.2.0 together with this package. `sitemap.json` files work in both directions between v0.2.1 and this version ([#95](https://github.com/Takazudo/zudo-website-planner/pull/95), [Runtime exports](https://zudo-website-planner.zudolab.dev/docs/reference/runtime-exports/)).
- The planner uses `@takazudo/zudo-icons` 0.2.0. Icon IDs and families are unchanged ([#95](https://github.com/Takazudo/zudo-website-planner/pull/95), [Icons](https://zudo-website-planner.zudolab.dev/docs/reference/icons/)).
- The npm page of this package has a README that says what the package does and how to start ([#86](https://github.com/Takazudo/zudo-website-planner/issues/86)).
- The note editor uses `@codemirror/view` 6.44.5 ([#81](https://github.com/Takazudo/zudo-website-planner/issues/81)).

## [0.2.1] - 2026-12-23

### Other Changes

- The planner now uses ZFB 10.1.0, and the peer dependency is exactly `@takazudo/zfb` 10.1.0. Update `@takazudo/zfb` and `@takazudo/zfb-runtime` to 10.1.0 together with this package. `sitemap.json` files work in both directions between v0.2.0 and this version ([#76](https://github.com/Takazudo/zudo-website-planner/pull/76), [Runtime exports](https://zudo-website-planner.zudolab.dev/docs/reference/runtime-exports/)).

## [0.2.0] - 2026-12-23

### Breaking Changes

- Pages you build yourself: the zudo-wind radius `lg` is gone, and the radius `round` is new. Use `rounded-md` in place of `rounded-lg`. The CSS properties `--zwp-radius-lg` and `--zwp-float-radius` are gone too, and `--zwp-node-shadow` is now `--zwp-shadow-node`. Projects that only use the planner page need no change, and `sitemap.json` files work in both directions between v0.1.6 and this version ([#72](https://github.com/Takazudo/zudo-website-planner/pull/72)).

### Features

- <kbd>⌘</kbd>+<kbd>K</kbd> or <kbd>Ctrl</kbd>+<kbd>K</kbd> opens the new command palette: find and run commands by name in Japanese or English, open a page or switch the project. The header has a button for it, which replaces the ⓘ button on phones ([#74](https://github.com/Takazudo/zudo-website-planner/pull/74), [Command palette](https://zudo-website-planner.zudolab.dev/docs/guides/command-palette/)).
- Buttons, site tree rows and map cards now explain themselves with the planner's own tooltips, which also work with the keyboard and show the shortcut. They replace the browser's tooltips ([#73](https://github.com/Takazudo/zudo-website-planner/pull/73), [What a button does](https://zudo-website-planner.zudolab.dev/docs/guides/search-navigation-map-controls/#what-a-button-does)).
- Each mark in 「凡例」 (Legend) has an eye button that shows or hides its color on the map. The choice is kept in your browser for each project and is not saved to `sitemap.json` ([#65](https://github.com/Takazudo/zudo-website-planner/pull/65), [Choosing which colors the map shows](https://zudo-website-planner.zudolab.dev/docs/guides/color-marks/#choosing-which-colors-the-map-shows)).

### Other Changes

- Dialogs, popovers, toolbars and input fields now have square corners. Only things you press stay round ([#72](https://github.com/Takazudo/zudo-website-planner/pull/72)).

## [0.1.6] - 2026-12-22

### Other Changes

- The package now includes this `CHANGELOG.md` ([#61](https://github.com/Takazudo/zudo-website-planner/pull/61)).

## [0.1.5] - 2026-12-22

### Features

- A project can have its own Markdown note, for its purpose and TODOs, opened with the notebook button next to the project name. It is stored as an optional top-level `body`; v0.1.4 ignores and keeps the field, so files with a note still open there ([#59](https://github.com/Takazudo/zudo-website-planner/pull/59), [Project note](https://zudo-website-planner.zudolab.dev/docs/guides/markdown-notes/#project-note)).
- 「ここだけを表示」 (Show only this) in the site tree now narrows the map to the same branch, and a label on the map names the branch and clears it ([#58](https://github.com/Takazudo/zudo-website-planner/pull/58), [Showing one branch on the map](https://zudo-website-planner.zudolab.dev/docs/guides/site-tree-and-canvas/#sitemap-canvas-showing-one-branch-on-the-map)).

## [0.1.4] - 2026-12-22

### Features

- Color marks: define up to eight colors with your own meanings in the new 「凡例」 (Legend) dialog, put them on pages and collections, select many pages with a box and mark them in one step, highlight pages by mark, and undo mark and legend changes. Marks are saved in `sitemap.json` and included in changes JSON. A file in which a page or collection has `marks` needs this release: version 0.1.3 and earlier reject it. Files without marks are unaffected ([#50](https://github.com/Takazudo/zudo-website-planner/issues/50), [Color marks and the legend](https://zudo-website-planner.zudolab.dev/docs/guides/color-marks/)).
- On a touch screen, pinch with two fingers on the map to zoom around the fingers; moving both fingers pans, and lifting one keeps panning. The page itself no longer zooms during the pinch ([#47](https://github.com/Takazudo/zudo-website-planner/pull/47)).

### Other Changes

- The selected page on the map now has an orange outline instead of an orange fill ([#50](https://github.com/Takazudo/zudo-website-planner/issues/50)).

## [0.1.3] - 2026-12-21

### Features

- The header theme button now opens a 「表示テーマ」 (Theme) dialog with Light, Dark and System choices. System follows the device and updates when it changes; it is the default ([#42](https://github.com/Takazudo/zudo-website-planner/pull/42)).

## [0.1.2] - 2026-12-21

### Features

- The map can spread a page collection into one tile per page and gather it back, per collection or all at once from the toolbar and display settings. Expand-all never spreads collections, and a level stays left-aligned while a collection in it is spread ([#38](https://github.com/Takazudo/zudo-website-planner/pull/38), [Site tree and canvas](https://zudo-website-planner.zudolab.dev/docs/guides/site-tree-and-canvas/)).

## [0.1.1] - 2026-12-20

### Other Changes

- The peer dependency on `@takazudo/zfb` moves to exactly `10.0.1`. Existing projects should install that ZFB version with this release.

## [0.1.0] - 2026-12-20

### Features

- First npm release: the planner UI, the version 2 data model and validator, the CLI and the ZFB preset.
- [Page collections](https://zudo-website-planner.zudolab.dev/docs/reference/page-collections/) group many real pages into one stacked canvas node with a page count ([#31](https://github.com/Takazudo/zudo-website-planner/issues/31)).
- The planner header shows the zudo-website-planner symbol, and its info button opens an about dialog ([#31](https://github.com/Takazudo/zudo-website-planner/issues/31)).
- Branches in the sidebar tree can be expanded, collapsed and focused ([#13](https://github.com/Takazudo/zudo-website-planner/pull/13)).

[Unreleased]: https://github.com/Takazudo/zudo-website-planner/commits/main
[0.2.3]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.2.3
[0.2.2]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.2.2
[0.2.1]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.2.1
[0.2.0]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.2.0
[0.1.6]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.6
[0.1.5]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.5
[0.1.4]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.4
[0.1.3]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.3
[0.1.2]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.2
[0.1.1]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.1
[0.1.0]: https://github.com/Takazudo/zudo-website-planner/releases/tag/v0.1.0
