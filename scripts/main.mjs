import { guard, watchUncaught } from "./errors.mjs";
import { MODULE_ID, MODULE_TITLE, ResizeApp, onRenderTokenHUD } from "./resize-app.mjs";

Hooks.once("init", () => {
  watchUncaught();
});

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if ( mod ) mod.api = { open: () => ResizeApp.open(), ResizeApp };
});

Hooks.on("getSceneControlButtons", controls => {
  const tokens = controls?.tokens;
  if ( !tokens?.tools ) return;
  tokens.tools.tqrResize = {
    name: "tqrResize",
    title: `${MODULE_TITLE}: imagem, escala e pés do token`,
    icon: "tqr-ic tqr-ic-scaling",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: guard(() => ResizeApp.open(), "abrir")
  };
});

Hooks.on("renderTokenHUD", guard(onRenderTokenHUD, "HUD"));
Hooks.on("controlToken", foundry.utils.debounce(() => ResizeApp.selectionChanged(), 50));
