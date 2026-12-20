// 16x16 rounded stroke helper
function sf(body: string, cls = "icon"): string {
  return `<svg class="${cls}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true">${body}</svg>`;
}

let brandGradSeq = 0;

export const icons = {
  closeTiny: `<svg width="8" height="8" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision"><path vector-effect="non-scaling-stroke" d="M2.6 2.6l4.8 4.8M7.4 2.6l-4.8 4.8"/></svg>`,
  minTiny: `<svg width="8" height="8" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision"><path vector-effect="non-scaling-stroke" d="M2.2 5h5.6"/></svg>`,
  maxTiny: `<svg width="8" height="8" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision"><path vector-effect="non-scaling-stroke" d="M2.8 7.2V3.3h3.9M7.2 2.8v3.9H3.3"/></svg>`,

  // list.bullet
  listTree: () => sf(`<circle cx="3.1" cy="4.2" r=".7" fill="currentColor" stroke="none"/><circle cx="3.1" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="3.1" cy="11.8" r=".7" fill="currentColor" stroke="none"/><path d="M5.4 4.2h7.6M5.4 8h7.6M5.4 11.8h7.6"/>`),
  // sparkles
  sparkles: () => sf(`<path d="M7.6 2.2l1.05 3.15L11.8 6.4 8.65 7.45 7.6 10.6 6.55 7.45 3.4 6.4l3.15-1.05L7.6 2.2z"/><path d="M12.2 9.9l.45 1.35 1.35.45-1.35.45-.45 1.35-.45-1.35-1.35-.45 1.35-.45.45-1.35z"/>`),
  // play.fill / stop.fill
  play: () => sf(`<path d="M5.1 3.5l7 4.5-7 4.5V3.5z" fill="currentColor" stroke="none"/>`, "icon icon-sm"),
  stop: () => sf(`<rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.4" fill="currentColor" stroke="none"/>`, "icon icon-sm"),
  // chevron.left / chevron.right / chevron.down
  chevLeft: () => sf(`<path d="M9.7 3.6L5.3 8l4.4 4.4"/>`),
  chevRight: () => sf(`<path d="M6.3 3.6L10.7 8l-4.4 4.4"/>`, "icon icon-sm"),
  chevDown: () => sf(`<path d="M3.6 6.2L8 10.6l4.4-4.4"/>`, "icon icon-sm"),
  // App mark
  appMark: () => {
    const id = `wc-bg-${++brandGradSeq}`;
    return `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" fill="none" shape-rendering="geometricPrecision" aria-hidden="true"><defs><linearGradient id="${id}" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38bdf8"/><stop offset="55%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient></defs><rect x="1.5" y="1.5" width="21" height="21" rx="5.2" fill="url(#${id})"/><path d="M12 3.5v17M3.5 12h17" stroke="#ffffff" stroke-opacity="0.22" stroke-width="0.9"/><rect x="4.5" y="4.5" width="15" height="15" rx="2.6" stroke="#ffffff" stroke-opacity="0.28" stroke-width="0.8"/><path d="M15.4 6.2c.4-.4 1-.4 1.4 0l1 1c.4.4.4 1 0 1.4l-2.3 2.3-2.4-2.4 2.3-2.3z" fill="#ffffff"/><path d="M12.2 9.4l2.4 2.4-6.9 6.9a1.15 1.15 0 0 1-1.63 0l-.77-.77a1.15 1.15 0 0 1 0-1.63l6.9-6.9z" fill="#e0f2fe"/><path d="M10.4 7.3l1.3-1.3c.7-.7 1.8-.7 2.5 0l.4.4-2.2 2.2-2-1.3z" fill="#bae6fd"/></svg>`;
  },
  // square.and.pencil / bubble.left.and.plus
  newChat: () => sf(`<path d="M2.8 3.6h10.4a1.2 1.2 0 0 1 1.2 1.2v5.4a1.2 1.2 0 0 1-1.2 1.2H6.6L3.6 13.7v-2.3h-.8a1.2 1.2 0 0 1-1.2-1.2V4.8a1.2 1.2 0 0 1 1.2-1.2z"/><path d="M8 5.6v3.8M6.1 7.5h3.8"/>`),
  // folder / folder.fill (open)
  folder: () => sf(`<path d="M2 4.7a1.2 1.2 0 0 1 1.2-1.2h2.7l1.2 1.3h5.7A1.2 1.2 0 0 1 14 6v5.3a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 11.3V4.7z"/>`),
  folderOpen: () => sf(`<path d="M2 5.2a1.2 1.2 0 0 1 1.2-1.2h2.6l1.1 1.2h5.9a1.2 1.2 0 0 1 1.2 1.2v.6H3.3L2 11.3V5.2z"/><path d="M2.2 11.4l1.2-4.4h10.8l-1.2 4.4a1 1 0 0 1-.97.74H3.16a1 1 0 0 1-.96-1.26z"/>`),
  // sun.max / moon (SF Symbols theme toggle)
  sun: () => sf(`<circle cx="8" cy="8" r="2.7"/><path d="M8 1.9v1.5M8 12.6v1.5M1.9 8h1.5M12.6 8h1.5M3.7 3.7l1.05 1.05M11.25 11.25l1.05 1.05M12.3 3.7l-1.05 1.05M4.75 11.25L3.7 12.3"/>`),
  moon: () => sf(`<path d="M12.6 10.2A5.2 5.2 0 0 1 5.8 3.4a5.2 5.2 0 1 0 6.8 6.8z"/>`),
  // doc
  file: () => sf(`<path d="M4.2 2.4h4.9l3.1 3.1v7a1.1 1.1 0 0 1-1.1 1.1H4.2a1.1 1.1 0 0 1-1.1-1.1v-9a1.1 1.1 0 0 1 1.1-1.1z"/><path d="M8.9 2.4v3.3h3.3"/>`),
  // Language glyphs
  fileGlyph: (label: string) =>
    `<svg class="icon icon-file" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="none" shape-rendering="geometricPrecision" aria-hidden="true"><text x="8" y="10.8" text-anchor="middle" fill="currentColor" font-family="var(--font-ui)" font-size="${label.length === 1 ? "10" : "7.6"}" font-weight="600" letter-spacing="-0.35">${label}</text></svg>`,
  // Minimalist Markdown (M↓)
  fileMarkdownMark: () =>
    sf(`<path d="M2.5 11.2V4.8l2.5 3.1 2.5-3.1v6.4M11.6 4.8v6.2M9.6 9.1l2 2.1 2-2.1"/>`, "icon icon-file"),
  // Minimalist Rust gear outline
  fileRustMark: () =>
    sf(`<circle cx="8" cy="8" r="3.4"/><path d="M8 2.2v1.6M8 12.2v1.6M2.2 8h1.6M12.2 8h1.6M3.9 3.9l1.1 1.1M11 11l1.1 1.1M12.1 3.9L11 5M5 11l-1.1 1.1"/>`, "icon icon-file"),
  // Minimalist Python diamond/loop outline
  filePythonMark: () =>
    sf(`<path d="M5.6 5.2a2.4 2.4 0 0 1 4.8 0v2.1a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 0 5 10.3v.5a2.4 2.4 0 0 0 4.8 0"/><circle cx="6.8" cy="4.3" r=".5" fill="currentColor" stroke="none"/><circle cx="9.2" cy="11.7" r=".5" fill="currentColor" stroke="none"/>`, "icon icon-file"),
  // Minimalist Swift swoosh outline
  fileSwiftMark: () =>
    sf(`<path d="M3.2 10.8c2.6 1.8 6.4 1.8 9.2-.7.4-.4.7.2.4 1-2.2 2.9-7.6 3.2-10.2.3"/><path d="M4.2 5.4l4.9 4M6.5 3.4l4.6 4.8M11.4 3.2c1.2 1.8 1.5 4.2.9 6.2"/>`, "icon icon-file"),
  // chevron.left.forwardslash.chevron.right (HTML / markup)
  fileMarkup: () =>
    sf(`<path d="M5.4 5.2L2.6 8l2.8 2.8M10.6 5.2L13.4 8l-2.8 2.8M8.8 4l-1.6 8"/>`, "icon icon-file"),
  // curlybraces (JSON)
  fileJson: () =>
    sf(`<path d="M5.8 3.2c-1 0-1.4.6-1.4 1.5v2c0 .7-.4 1.1-1.1 1.3.7.2 1.1.6 1.1 1.3v2c0 .9.4 1.5 1.4 1.5M10.2 3.2c1 0 1.4.6 1.4 1.5v2c0 .7.4 1.1 1.1 1.3-.7.2-1.1.6-1.1 1.3v2c0 .9-.4 1.5-1.4 1.5"/>`, "icon icon-file"),
  // number / grid (CSS / SCSS)
  fileStyle: () =>
    sf(`<path d="M6.4 3.2L4.8 12.8M11.2 3.2L9.6 12.8M3.3 6.2h9.8M2.8 9.8h9.8"/>`, "icon icon-file"),
  // gearshape (TOML / config)
  fileConfig: () =>
    sf(`<circle cx="8" cy="8" r="2"/><path d="M8 2.4v1.4M8 12.2v1.4M2.4 8h1.4M12.2 8h1.4M4 4l1 1M11 11l1 1M12 4l-1 1M5 11l-1 1"/>`, "icon icon-file"),
  // doc.text (Markdown)
  fileMarkdown: () =>
    sf(`<path d="M3.6 2.4h8.8a1.1 1.1 0 0 1 1.1 1.1v9a1.1 1.1 0 0 1-1.1 1.1H3.6a1.1 1.1 0 0 1-1.1-1.1v-9a1.1 1.1 0 0 1 1.1-1.1z"/><path d="M5 5.8h6M5 8.2h6M5 10.6h3.5"/>`, "icon icon-file"),
  // photo (Images / SVG)
  fileImage: () =>
    sf(`<rect x="2.2" y="3.1" width="11.6" height="9.8" rx="1.4"/><circle cx="5.6" cy="6.2" r="1.1"/><path d="M3.2 11.4l3.1-3.1 2.2 2.2 1.8-1.8 2.5 2.7"/>`, "icon icon-file"),
  // terminal / shell script
  fileShell: () =>
    sf(`<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M4.6 6.2L6.8 8l-2.2 1.8M8 10h3.2"/>`, "icon icon-file"),
  // chevron.left.forwardslash.chevron.right
  code: () => sf(`<path d="M5.2 5.2L2.4 8l2.8 2.8M10.8 5.2L13.6 8l-2.8 2.8M8.8 3.6l-1.6 8.8"/>`),
  // doc.text
  planDoc: () => sf(`<path d="M3.6 2.4h8.8a1.1 1.1 0 0 1 1.1 1.1v9a1.1 1.1 0 0 1-1.1 1.1H3.6a1.1 1.1 0 0 1-1.1-1.1v-9a1.1 1.1 0 0 1 1.1-1.1z"/><path d="M5.3 5.8h5.4M5.3 8.2h5.4M5.3 10.6h3.2"/>`),
  // arrow.left.arrow.right.square / diff
  diff: () => sf(`<path d="M4.5 3.6v8.8M2.5 6h4M9.5 10.4h4M8 3.6h4.2a1.2 1.2 0 0 1 1.2 1.2v6.4"/>`, "icon icon-sm"),
  // arrow.triangle.branch
  gitBranch: () => sf(`<circle cx="4.5" cy="3.8" r="1.35"/><circle cx="4.5" cy="12.2" r="1.35"/><circle cx="11.5" cy="5.4" r="1.35"/><path d="M4.5 5.2v5.6M11.5 6.8c0 2.5-2.1 2.9-7 3.6"/>`, "icon icon-sm"),
  // sidebar.trailing / sidebar.leading
  sidebarRight: () => sf(`<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M10.2 2.8v10.4M11.8 5.5h.8M11.8 7.6h.8"/>`),
  sidebarLeft: () => sf(`<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M5.8 2.8v10.4M3.4 5.5h.8M3.4 7.6h.8"/>`),
  // slider.horizontal.3
  sliders: () => sf(`<path d="M2.6 4.4h10.8M2.6 8h10.8M2.6 11.6h10.8"/><circle cx="5.4" cy="4.4" r="1.3" fill="var(--bg-bar)"/><circle cx="10.6" cy="8" r="1.3" fill="var(--bg-bar)"/><circle cx="6.4" cy="11.6" r="1.3" fill="var(--bg-bar)"/>`),
  // rectangle.split.2x1
  splitAdd: () => sf(`<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M8 2.8v10.4"/>`),
  // rectangle.bottomthird.inset.filled / terminal
  terminal: () => sf(`<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M4.7 6.3L6.6 8l-1.9 1.7M8 10h2.9"/>`, "icon icon-sm"),
  // plus / xmark / magnifyingglass
  plus: () => sf(`<path d="M8 3.1v9.8M3.1 8h9.8"/>`, "icon icon-sm"),
  close: () => sf(`<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>`, "icon icon-sm"),
  search: () => sf(`<circle cx="7" cy="7" r="3.9"/><path d="M9.9 9.9l3 3"/>`, "icon icon-sm"),
  // exclamationmark.triangle / xmark.circle
  warning: () => sf(`<path d="M8 2.5l5.4 9.8H2.6L8 2.5z"/><path d="M8 6.4v2.7M8 10.9v.1"/>`, "icon icon-sm"),
  errorCircle: () => sf(`<circle cx="8" cy="8" r="5.5"/><path d="M6 6l4 4M10 6l-4 4"/>`, "icon icon-sm"),
  // arrow.up / trash / checkmark
  arrowUp: () => sf(`<path d="M8 11.9V4.1M4.5 7.6L8 4.1l3.5 3.5"/>`, "icon icon-sm"),
  trash: () => sf(`<path d="M3 4.5h10M6.2 4.5V3.1h3.6v1.4M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1"/>`, "icon icon-sm"),
  check: () => sf(`<path d="M3.2 8.2l3.1 3.1 6.5-6.6"/>`, "icon icon-sm"),
  // square.grid.2x2
  grid: () => sf(`<rect x="2.5" y="2.5" width="4.2" height="4.2" rx=".9"/><rect x="9.3" y="2.5" width="4.2" height="4.2" rx=".9"/><rect x="2.5" y="9.3" width="4.2" height="4.2" rx=".9"/><rect x="9.3" y="9.3" width="4.2" height="4.2" rx=".9"/>`, "icon icon-sm"),
  // gearshape
  settings: () => sf(`<circle cx="8" cy="8" r="2.1"/><path d="M8 2.1v1.5M8 12.4v1.5M2.1 8h1.5M12.4 8h1.5M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1"/>`, "icon icon-sm"),
  // info.circle
  info: () => sf(`<circle cx="8" cy="8" r="5.5"/><path d="M8 7.3v3.5M8 5.2v.1"/>`, "icon icon-sm"),
  // rectangle.stack / circle.grid.cross (mode chooser)
  modePlan: () => sf(`<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.1 6h5.8M5.1 8.4h5.8M5.1 10.8h3.4"/>`, "icon icon-sm"),
  modeReview: () => sf(`<circle cx="6.2" cy="8" r="3.4"/><circle cx="9.8" cy="8" r="3.4"/>`, "icon icon-sm"),
  // pencil / square.and.arrow.down
  edit: () => sf(`<path d="M10.7 2.9l2.4 2.4-7.1 7.1-3.1.7.7-3.1 7.1-7.1z"/>`, "icon icon-sm"),
  save: () => sf(`<path d="M8 2.6v7.1M5.2 7l2.8 2.7L10.8 7M3.2 12.4h9.6"/>`, "icon icon-sm"),
  // laptopcomputer
  laptop: () => sf(`<rect x="2.7" y="3.6" width="10.6" height="6.8" rx="1"/><path d="M1.6 12h12.8"/>`, "icon icon-sm"),
  // ellipsis
  more: () => sf(`<circle cx="4" cy="8" r=".85" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".85" fill="currentColor" stroke="none"/><circle cx="12" cy="8" r=".85" fill="currentColor" stroke="none"/>`, "icon icon-sm"),
  // bolt
  bolt: () => sf(`<path d="M8.8 2L3.8 8.8h4L7 14l5.2-6.8H8.3L8.8 2z"/>`, "icon icon-sm"),
  // eye / eye.slash
  eye: () => sf(`<path d="M1.8 8s2.3-4.1 6.2-4.1S14.2 8 14.2 8s-2.3 4.1-6.2 4.1S1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.8"/>`, "icon icon-sm"),
  eyeOff: () => sf(`<path d="M2.2 2.2l11.6 11.6"/><path d="M6.4 4.1A6.5 6.5 0 0 1 8 3.9c3.9 0 6.2 4.1 6.2 4.1a11 11 0 0 1-2 2.5M9.7 11.8A6.5 6.5 0 0 1 8 12.1C4.1 12.1 1.8 8 1.8 8a11 11 0 0 1 2.7-3.1"/>`, "icon icon-sm"),
  // Provider brand marks
  brandClaude: () =>
    `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" shape-rendering="geometricPrecision" aria-hidden="true"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z" fill="#D97757" fill-rule="nonzero"/></svg>`,
  brandGrok: () =>
    `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" shape-rendering="geometricPrecision" aria-hidden="true"><path d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/></svg>`,
  brandGemini: () => {
    const n = ++brandGradSeq;
    const p = "M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z";
    return `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" shape-rendering="geometricPrecision" aria-hidden="true"><defs><linearGradient gradientUnits="userSpaceOnUse" id="gem0-${n}" x1="7" x2="11" y1="15.5" y2="12"><stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="gem1-${n}" x1="8" x2="11.5" y1="5.5" y2="11"><stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="gem2-${n}" x1="3.5" x2="17.5" y1="13.5" y2="12"><stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/></linearGradient></defs><path d="${p}" fill="#3186FF"/><path d="${p}" fill="url(#gem0-${n})"/><path d="${p}" fill="url(#gem1-${n})"/><path d="${p}" fill="url(#gem2-${n})"/></svg>`;
  },
  brandOpenAI: () =>
    `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" fill="#10A37F" fill-rule="evenodd" shape-rendering="geometricPrecision" aria-hidden="true"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/></svg>`,
  brandAntigravity: () => {
    const id = `agy-g-${++brandGradSeq}`;
    return `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" fill="none" shape-rendering="geometricPrecision" aria-hidden="true"><defs><linearGradient id="${id}" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#4285F4"/><stop offset="50%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#38BDF8"/></linearGradient></defs><path fill="url(#${id})" d="M12 2L3 21h4.2l1.8-4.2h6l1.8 4.2H21L12 2zm0 6.4l2.1 5h-4.2l2.1-5z"/></svg>`;
  },
  brandDeepSeek: () =>
    `<svg class="icon icon-brand" width="16" height="16" viewBox="0 0 24 24" shape-rendering="geometricPrecision" aria-hidden="true"><path d="M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z" fill="#4D6BFE"/></svg>`,
};

export type ProviderBrand = "claude" | "grok" | "gemini" | "openai" | "antigravity" | "deepseek" | "generic";

export function detectProviderBrand(text: string): ProviderBrand {
  const s = text.toLowerCase();
  if (s.includes("claude") || s.includes("anthropic") || s.includes("sonnet") || s.includes("opus") || s.includes("haiku")) {
    return "claude";
  }
  if (s.includes("grok") || s.includes("xai") || s.includes("x.ai")) {
    return "grok";
  }
  if (s.includes("gemini") || s.includes("google") || s.includes("palm")) {
    return "gemini";
  }
  if (s.includes("openai") || s.includes("gpt") || s.includes("o1") || s.includes("o3") || s.includes("o4") || s.includes("codex")) {
    return "openai";
  }
  if (s.includes("deepseek")) {
    return "deepseek";
  }
  if (s.includes("antigravity") || s.includes("agy")) {
    return "antigravity";
  }
  return "generic";
}

export function providerBrandIcon(text: string): string {
  switch (detectProviderBrand(text)) {
    case "claude":
      return icons.brandClaude();
    case "grok":
      return icons.brandGrok();
    case "gemini":
      return icons.brandGemini();
    case "openai":
      return icons.brandOpenAI();
    case "deepseek":
      return icons.brandDeepSeek();
    case "antigravity":
      return icons.brandAntigravity();
    default:
      return icons.bolt();
  }
}

export function fileIcon(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot >= 0 ? lower.slice(dot + 1) : "";

  if (ext === "ts" || ext === "tsx" || ext === "mts" || ext === "cts") return icons.fileGlyph("TS");
  if (ext === "js" || ext === "jsx" || ext === "mjs" || ext === "cjs") return icons.fileGlyph("JS");
  if (ext === "rs") return icons.fileRustMark();
  if (ext === "swift") return icons.fileSwiftMark();
  if (ext === "go") return icons.fileGlyph("GO");
  if (ext === "c") return icons.fileGlyph("C");
  if (ext === "h") return icons.fileGlyph("H");
  if (ext === "cpp" || ext === "cc" || ext === "cxx" || ext === "hpp") return icons.fileGlyph("C+");
  if (ext === "py") return icons.filePythonMark();
  if (ext === "kt") return icons.fileGlyph("KT");
  if (ext === "java") return icons.fileGlyph("JV");
  if (ext === "json" || ext === "jsonc") return icons.fileJson();
  if (ext === "html" || ext === "htm" || ext === "xml") return icons.fileMarkup();
  if (ext === "css" || ext === "scss" || ext === "sass" || ext === "less") return icons.fileStyle();
  if (ext === "sh" || ext === "bash" || ext === "zsh" || ext === "ps1" || ext === "bat" || ext === "cmd") {
    return icons.fileShell();
  }
  if (ext === "toml" || ext === "yaml" || ext === "yml" || ext === "ini" || ext === "env" || lower === "cargo.lock") {
    return icons.fileConfig();
  }
  if (ext === "md" || ext === "mdx") return icons.fileMarkdownMark();
  if (ext === "txt") return icons.fileMarkdown();
  if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "svg" || ext === "webp" || ext === "ico" || ext === "gif") {
    return icons.fileImage();
  }
  return icons.file();
}
