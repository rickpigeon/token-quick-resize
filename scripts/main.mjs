/**
 * Token Quick Resize — Foundry VTT v13.
 * Scene-control button + token HUD button that open the quick resize window.
 */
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
    icon: "fa-solid fa-up-right-and-down-left-from-center",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: guard(() => ResizeApp.open(), "abrir")
  };
});

Hooks.on("renderTokenHUD", guard(onRenderTokenHUD, "HUD"));
