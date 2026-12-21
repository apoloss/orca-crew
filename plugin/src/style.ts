export const css = `
:root{color-scheme:dark;--ink:#edf3ff;--sub:#a3aec0;--surface:#20242c;--line:#363d4b;--accent:#a8cfff;--active:#213e66;--good:#a0e6c8;--bad:#ffd19d;--bg:#17191e;--mono:ui-monospace,"SF Mono",Menlo,monospace}
:root.light{color-scheme:light;--ink:#11213d;--sub:#4f6178;--surface:#f0f5fc;--line:#c2ccda;--accent:#214e96;--active:#d7e8ff;--good:#21694c;--bad:#914210;--bg:#fafcff}
*{box-sizing:border-box}
html{overflow-anchor:none;scrollbar-width:thin}
body{margin:0;padding:12px;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--orca-background,var(--bg));color:var(--ink);overflow-wrap:anywhere}
main{max-width:550px;margin:auto}
button,select,input{min-width:0;color:inherit;background:var(--surface);font:inherit;padding:7px 9px;border-radius:7px;border:1px solid var(--line)}
select,input{width:100%;text-overflow:ellipsis}
button,summary,select{cursor:pointer}
button:hover,select:hover{border-color:var(--accent)}
button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button:disabled{opacity:.55;cursor:default}
h1,h2,p{margin:0}
h1{font-size:16px;font-weight:650;letter-spacing:-.5px}
h2{font-size:15px;font-weight:600;line-height:1.35;letter-spacing:-.25px}
.stack{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.row{display:flex;align-items:center;gap:7px;justify-content:space-between}
.row>*{min-width:0}
.row>select{flex:1}
.kicker{font:600 10.5px/1.4 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--sub)}
.quiet,summary{color:var(--sub);font-size:12px}
.title{display:flex;align-items:center;gap:8px}
.brand{width:16px;height:14px;background:var(--accent);clip-path:polygon(0 32%,15% 32%,15% 15%,30% 15%,30% 0,70% 0,70% 15%,85% 15%,85% 32%,100% 32%,100% 84%,83% 84%,83% 100%,66% 100%,66% 84%,34% 84%,34% 100%,17% 100%,17% 84%,0 84%,0 32%,25% 32%,25% 65%,38% 65%,38% 32%,63% 32%,63% 65%,76% 65%,76% 32%)}
.ghost{border:0;padding:4px;background:none;font-size:12px;color:var(--sub)}
.ghost:hover{color:var(--accent)}
.refresh{font-size:19px;line-height:1}
.primary{background:#abd1ff;color:#0f2346;border-color:#b6d7ff;font-weight:650}
.primary:hover{background:#c4dfff}
.danger{color:var(--bad)}
.scene{position:relative;border-radius:5px;overflow:hidden;outline:1px solid #835455;box-shadow:0 2px 0 #0c172d}
canvas{display:block;width:100%;height:auto;image-rendering:pixelated}
.spot{position:absolute;border:0;border-radius:0;padding:0;background:transparent}
.spot:hover{background:#fff4ae19;outline:1px dashed #463052;outline-offset:-3px}

.chip{border:none;display:flex;align-items:center;gap:6px;border-radius:5px;font:600 10px/1.35 var(--mono);padding:6px 5px;background:transparent;color:var(--sub)}
.chip:before{content:"";width:6px;height:6px;background:#8faaff;box-shadow:0 0 0 2px #7998f523}
.chip:hover:not(:disabled){background:var(--surface)}
.chip.working:before{background:#45d6ac;box-shadow:0 0 0 2px #45d6ac22}
.chip.blocked{color:var(--bad);background:#f5625620}
.chip.blocked:before{background:#ff655d;box-shadow:0 0 0 2px #ff655d22}
.legend{display:flex;flex-wrap:wrap;gap:4px 8px;justify-content:center}
.notice{color:var(--bad)}
.plan:empty{display:none}
.spot:focus-visible{outline-offset:-2px;outline:2px dashed #50384e}
.plan{padding-top:12px;margin-top:3px;border-top:1px solid var(--line)}
.info,.task{padding:10px;border:1px solid var(--line);border-radius:8px;gap:7px}
.info{background:var(--surface);color:var(--accent)}
.info b{font-size:12px}
.success{color:var(--good)}
.setupAction{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:6px;min-width:94px;padding:6px 9px;font-size:12px;font-weight:600;border:1px solid var(--line);border-radius:7px}
.pending:disabled{opacity:1;cursor:progress}
.pending:before{content:"";width:10px;height:10px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%}
.installed{color:var(--good);background:#38cc8a14;border-color:#38cc8a4d;border-radius:20px}
@media(prefers-reduced-motion:no-preference){.pending:before{animation:spin .75s linear infinite}.installed{animation:appear .18s ease-out}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes appear{from{opacity:.4;transform:scale(.94)}}
.mini{font:11px var(--mono);color:var(--accent);flex-shrink:0}
.task{font-size:12px}
.task summary{font-size:12px}
.task strong{font-size:13px;font-weight:560}
.task details[open] summary{margin-bottom:8px}
.task p,.info p{white-space:pre-wrap}
.task label{color:var(--sub);font-size:12px}
.task input{margin-top:5px}
.tag{font-size:11px;font-weight:550;padding:2px 6px;white-space:nowrap;background:var(--surface);border-radius:4px}

.room:empty,.teamEditor:empty,.teamEditor:not(:empty)~*{display:none}
.faces{display:flex;gap:5px;flex-wrap:wrap}
.avatar{width:32px;height:32px;flex:none;border-radius:5px}
.face{padding:2px;border:2px solid transparent;background:transparent}
.face[aria-pressed=true]{border-color:var(--accent)}
.teamEditor textarea{font-size:13px;resize:vertical;min-height:72px;width:100%;font:inherit;padding:8px;background:var(--surface);border:1px solid var(--line);color:var(--ink);border-radius:6px}
.teamEditor label{display:grid;gap:4px;flex:1}
.teamEditor .task input{margin:0}
.share{display:flex;gap:6px;align-items:center}
.share input{width:16px;height:16px;accent-color:var(--accent)}
.speech{position:absolute;top:-8%;left:0;right:0;line-height:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#fff4d5;color:#30243e;padding:3px 5px;font-weight:600;font-size:11px;box-shadow:0 2px 0 #30243e;border-radius:5px}
.spot:has(.speech):after{content:"";position:absolute;top:calc(-8% + 20px);left:48%;border:5px solid transparent;border-top-color:#fff4d5}
.speech:empty{display:none}
.room{padding-top:5px}
.room .task{border-left:3px solid var(--accent);background:var(--surface)}
.room .sender{color:var(--accent);padding:0;font-weight:650}
.room .task p{font-size:13px}
.transcript{max-height:340px;overflow:auto}
@media(max-width:335px){body{padding:9px}.kicker{font-size:10px}.legend{gap:3px}}
`;
