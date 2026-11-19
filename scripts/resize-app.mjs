/**
 * Token Quick Resize: players (or the GM) turn a transparent sprite (Retrograde Minis style) into a
 * token that "stands" on its space: image, fit, scale, foot height (anchor) and mirror, applied to
 * the selected tokens and, optionally, to the actor's prototype token.
 * Extracted from Lancer Sitreps (the "Mini do mech" window); works with any system.
 */
import { guardActions } from "./errors.mjs";

export const MODULE_ID = "token-quick-resize";
export const MODULE_TITLE = "Token Quick Resize";
const APP_ID = `${MODULE_ID}-app`;
const { ApplicationV2 } = foundry.applications.api;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);

function ownedSelected() {
  return (canvas?.tokens?.controlled ?? []).map(t => t.document).filter(d => d.isOwner);
}

export class ResizeApp extends ApplicationV2 {
  constructor(options = {}) {
    super(options);
    const first = ownedSelected()[0];
    const tex = first?.texture ?? {};
    const saved = first?.getFlag(MODULE_ID, "mini") ?? {};
    this.cfg = {
      src: saved.src ?? tex.src ?? "",
      scale: saved.scale ?? Math.abs(tex.scaleY ?? 1.45),
      anchorY: saved.anchorY ?? tex.anchorY ?? 0.66,
      mirror: (tex.scaleX ?? 1) < 0,
      prototype: true
    };
  }

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["token-quick-resize"],
    window: { title: "Token Quick Resize", icon: "fa-solid fa-up-right-and-down-left-from-center", resizable: true },
    position: { width: 520, height: "auto" },
    actions: guardActions({ browse: ResizeApp.#onBrowse, apply: ResizeApp.#onApply, reset: ResizeApp.#onReset, preset: ResizeApp.#onPreset })
  };

  static open() {
    if ( !ownedSelected().length ) return ui.notifications.warn(`${MODULE_TITLE}: selecione no mapa um token seu primeiro.`);
    foundry.applications.instances.get(APP_ID)?.close();
    const app = new ResizeApp();
    app.render({ force: true });
    return app;
  }

  async _renderHTML() {
    const c = this.cfg;
    const tokens = ownedSelected();
    return `<div class="tqr-body">
      <p class="tqr-hint">Tokens: <b>${tokens.map(t => esc(t.name)).join(", ") || "nenhum"}</b>. Use um PNG/WebP com fundo transparente (como os sprites da Retrograde Minis). O token mantém o tamanho dele na grade; só a imagem cresce e pode passar da borda do espaço, para a mini "ficar de pé".</p>
      <div class="tqr-grid">
        <div class="tqr-preview" style="--anchor:${c.anchorY};--scale:${c.scale};--flip:${c.mirror ? -1 : 1}">
          <div class="tqr-space"></div>
          ${c.src ? `<img src="${esc(c.src)}" alt="">` : `<span>sem imagem</span>`}
        </div>
        <div class="tqr-form">
          <label>Imagem<div class="tqr-row"><input type="text" name="src" value="${esc(c.src)}"><button type="button" data-action="browse" data-tooltip="Escolher arquivo"><i class="fa-solid fa-folder-open"></i></button></div></label>
          <label>Escala da imagem <output>${c.scale.toFixed(2)}</output><input type="range" name="scale" min="0.3" max="3" step="0.05" value="${c.scale}"></label>
          <div class="tqr-row tqr-presets">
            ${[0.75, 1, 1.25, 1.5, 2].map(v => `<button type="button" data-action="preset" data-scale="${v}">${String(v).replace(".", ",")}×</button>`).join("")}
          </div>
          <label>Altura dos pés <output>${c.anchorY.toFixed(2)}</output><input type="range" name="anchorY" min="0.3" max="0.95" step="0.01" value="${c.anchorY}"></label>
          <label class="tqr-check"><input type="checkbox" name="mirror" ${c.mirror ? "checked" : ""}> Espelhar (virar para o outro lado)</label>
          <label class="tqr-check"><input type="checkbox" name="prototype" ${c.prototype ? "checked" : ""}> Guardar também no token-protótipo do ator</label>
        </div>
      </div>
      <div class="tqr-row tqr-foot">
        <button type="button" data-action="reset"><i class="fa-solid fa-rotate-left"></i> Token normal</button>
        <span class="tqr-grow"></span>
        <button type="button" class="tqr-primary" data-action="apply"><i class="fa-solid fa-check"></i> Aplicar</button>
      </div>
    </div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    root.querySelectorAll("[name]").forEach(el => el.addEventListener(el.type === "range" ? "input" : "change", () => {
      const n = el.name;
      this.cfg[n] = el.type === "checkbox" ? el.checked : el.type === "range" ? Number(el.value) : el.value;
      const out = el.closest("label")?.querySelector("output");
      if ( out ) out.textContent = Number(el.value).toFixed(2);
      this.#updatePreview();
      if ( n === "src" ) this.render();
    }));
  }

  #updatePreview() {
    const pv = this.element?.querySelector(".tqr-preview");
    pv?.style.setProperty("--anchor", this.cfg.anchorY);
    pv?.style.setProperty("--scale", this.cfg.scale);
    pv?.style.setProperty("--flip", this.cfg.mirror ? -1 : 1);
  }

  static #onPreset(event, target) {
    this.cfg.scale = Number(target.dataset.scale) || 1;
    this.render();
  }

  static #onBrowse() {
    const FP = foundry.applications.apps.FilePicker.implementation;
    new FP({ type: "image", current: this.cfg.src, callback: path => {
      this.cfg.src = path;
      this.render();
    } }).render({ force: true });
  }

  static async #onApply() {
    const c = this.cfg;
    if ( !c.src ) return ui.notifications.warn(`${MODULE_TITLE}: escolha a imagem.`);
    const sx = c.scale * (c.mirror ? -1 : 1);
    const patch = {
      "texture.src": c.src, "texture.fit": "contain", "texture.scaleX": sx, "texture.scaleY": c.scale,
      "texture.anchorX": 0.5, "texture.anchorY": c.anchorY, lockRotation: true, "ring.enabled": false,
      [`flags.${MODULE_ID}.mini`]: { src: c.src, scale: c.scale, anchorY: c.anchorY }
    };
    for ( const t of ownedSelected() ) {
      await t.update(patch);
      if ( c.prototype && t.actor?.isOwner ) {
        const proto = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`prototypeToken.${k}`, v]));
        await t.actor.update(proto);
      }
    }
    ui.notifications.info(`${MODULE_TITLE}: aplicado.`);
  }

  static async #onReset() {
    for ( const t of ownedSelected() ) {
      await t.update({ "texture.scaleX": 1, "texture.scaleY": 1, "texture.anchorX": 0.5, "texture.anchorY": 0.5, "texture.fit": "contain" });
      await t.unsetFlag(MODULE_ID, "mini");
    }
    this.close();
  }
}

/** Token HUD button (right column) that opens the window for this token. */
export function onRenderTokenHUD(hud, html) {
  const token = hud.document ?? hud.object?.document;
  if ( !token?.isOwner ) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.right") ?? root?.querySelector(".col");
  if ( !col ) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "control-icon";
  btn.dataset.tooltip = "Token Quick Resize";
  btn.innerHTML = `<i class="fa-solid fa-up-right-and-down-left-from-center"></i>`;
  btn.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const obj = token.object;
    if ( obj && !obj.controlled ) obj.control?.({ releaseOthers: true });
    ResizeApp.open();
  });
  col.appendChild(btn);
}
