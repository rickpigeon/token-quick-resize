import { guard, guardActions } from "./errors.mjs";

export const MODULE_ID = "token-quick-resize";
export const MODULE_TITLE = "Token Quick Resize";
const APP_ID = `${MODULE_ID}-app`;
const PRESETS = [0.75, 1, 1.25, 1.5, 2];
const { ApplicationV2 } = foundry.applications.api;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
const dec = (n, digits = 2) => Number(n).toFixed(digits).replace(".", ",");
const number = (value, fallback) => (value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : fallback);

function ownedSelected() {
  return (canvas?.tokens?.controlled ?? []).map(t => t.document).filter(d => d.isOwner);
}

function originalOf(data) {
  const tex = data?.texture ?? {};
  return {
    fit: tex.fit ?? "contain",
    scaleX: number(tex.scaleX, 1),
    scaleY: number(tex.scaleY, 1),
    anchorX: number(tex.anchorX, 0.5),
    anchorY: number(tex.anchorY, 0.5),
    lockRotation: !!data?.lockRotation,
    ring: !!data?.ring?.enabled
  };
}

function miniPatch(cfg, data) {
  const saved = data?.flags?.[MODULE_ID]?.mini;
  const orig = saved ? saved.orig ?? null : originalOf(data);
  return {
    "texture.src": cfg.src,
    "texture.fit": "contain",
    "texture.scaleX": cfg.scale * (cfg.mirror ? -1 : 1),
    "texture.scaleY": cfg.scale,
    "texture.anchorX": 0.5,
    "texture.anchorY": cfg.anchorY,
    lockRotation: true,
    "ring.enabled": false,
    [`flags.${MODULE_ID}.mini`]: { src: cfg.src, scale: cfg.scale, anchorY: cfg.anchorY, orig }
  };
}

function normalPatch(data) {
  const orig = data?.flags?.[MODULE_ID]?.mini?.orig;
  const o = orig ?? { fit: "contain", scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 };
  const patch = {
    "texture.fit": o.fit,
    "texture.scaleX": o.scaleX,
    "texture.scaleY": o.scaleY,
    "texture.anchorX": o.anchorX,
    "texture.anchorY": o.anchorY,
    [`flags.${MODULE_ID}.mini`]: null
  };
  if ( orig ) Object.assign(patch, { lockRotation: o.lockRotation, "ring.enabled": o.ring });
  return patch;
}

async function updateTokens(tokens, patchOf) {
  const byScene = new Map();
  for ( const t of tokens ) {
    if ( !byScene.has(t.parent) ) byScene.set(t.parent, []);
    byScene.get(t.parent).push({ _id: t.id, ...patchOf(t) });
  }
  for ( const [scene, updates] of byScene ) await scene.updateEmbeddedDocuments("Token", updates);
}

function baseActors(tokens) {
  const ids = new Set(tokens.map(t => t.actorId).filter(Boolean));
  return [...ids].map(id => game.actors.get(id)).filter(a => a?.isOwner);
}

async function updatePrototypes(tokens, patchOf) {
  for ( const actor of baseActors(tokens) ) {
    const patch = patchOf(actor.prototypeToken);
    if ( patch ) await actor.update(Object.fromEntries(Object.entries(patch).map(([k, v]) => [`prototypeToken.${k}`, v])));
  }
}

export class ResizeApp extends ApplicationV2 {
  constructor(options = {}) {
    super(options);
    const first = ownedSelected()[0];
    const tex = first?.texture ?? {};
    const saved = first?.getFlag(MODULE_ID, "mini") ?? {};
    this.cfg = {
      src: saved.src ?? tex.src ?? "",
      scale: number(saved.scale, Math.abs(number(tex.scaleY, 1))),
      anchorY: number(saved.anchorY, number(tex.anchorY, 0.5)),
      mirror: number(tex.scaleX, 1) < 0,
      prototype: true
    };
  }

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["token-quick-resize"],
    window: { title: MODULE_TITLE, icon: "tqr-ic tqr-ic-scaling", resizable: true },
    position: { width: 540, height: "auto" },
    actions: guardActions({ browse: ResizeApp.#onBrowse, apply: ResizeApp.#onApply, reset: ResizeApp.#onReset, preset: ResizeApp.#onPreset })
  };

  static async open() {
    if ( !ownedSelected().length ) {
      ui.notifications.warn(`${MODULE_TITLE}: selecione no mapa um token seu primeiro.`);
      return null;
    }
    await foundry.applications.instances.get(APP_ID)?.close();
    const app = new ResizeApp();
    await app.render({ force: true });
    return app;
  }

  static selectionChanged() {
    const app = foundry.applications.instances.get(APP_ID);
    if ( app?.rendered ) app.#syncTokens();
  }

  async _renderHTML() {
    const c = this.cfg;
    const hex = !!canvas?.grid?.isHexagonal;
    return `<div class="tqr-body">
      <p class="tqr-tokens" aria-live="polite"></p>
      <div class="tqr-grid">
        <div class="tqr-preview${hex ? " is-hex" : ""}">
          <div class="tqr-space"></div>
          <img alt="Prévia do token" hidden>
          <span class="tqr-none">Sem imagem</span>
        </div>
        <div class="tqr-form">
          <label class="tqr-field" for="${APP_ID}-src">Imagem</label>
          <div class="tqr-row">
            <input id="${APP_ID}-src" type="text" name="src" value="${esc(c.src)}">
            <button type="button" class="tqr-square" data-action="browse" data-tooltip="Escolher arquivo" aria-label="Escolher arquivo"><i class="tqr-ic tqr-ic-folder-open"></i></button>
          </div>
          <label class="tqr-field" for="${APP_ID}-scale">Escala da imagem <output data-out="scale"></output></label>
          <input id="${APP_ID}-scale" type="range" name="scale" min="0.3" max="3" step="0.05" value="${c.scale}">
          <div class="tqr-presets" role="group" aria-label="Escalas prontas">
            ${PRESETS.map(v => `<button type="button" data-action="preset" data-scale="${v}">${String(v).replace(".", ",")}×</button>`).join("")}
          </div>
          <label class="tqr-field" for="${APP_ID}-anchorY">Altura dos pés <output data-out="anchorY"></output></label>
          <input id="${APP_ID}-anchorY" type="range" name="anchorY" min="0.3" max="0.95" step="0.01" value="${c.anchorY}">
          <label class="tqr-check"><input type="checkbox" name="mirror" ${c.mirror ? "checked" : ""}> Espelhar a imagem</label>
          <label class="tqr-check"><input type="checkbox" name="prototype" ${c.prototype ? "checked" : ""}> Valer também para os próximos tokens do ator</label>
        </div>
      </div>
      <p class="tqr-hint">Use PNG ou WebP com fundo transparente. O token mantém o tamanho dele na grade: só a imagem cresce e pode passar da borda do espaço.</p>
      <div class="tqr-foot">
        <button type="button" data-action="reset"><i class="tqr-ic tqr-ic-rotate-ccw"></i> Token normal</button>
        <button type="button" class="tqr-primary" data-action="apply"><i class="tqr-ic tqr-ic-check"></i> Aplicar</button>
      </div>
    </div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const read = el => {
      this.cfg[el.name] = el.type === "checkbox" ? el.checked : el.type === "range" ? Number(el.value) : el.value.trim();
      this.#sync();
    };
    for ( const el of this.element.querySelectorAll("[name]") ) el.addEventListener(el.type === "range" ? "input" : "change", guard(() => read(el), "ajuste"));
    const img = this.element.querySelector(".tqr-preview img");
    img.addEventListener("error", () => this.#showImage(false));
    img.addEventListener("load", () => this.#showImage(true));
    this.#sync();
    this.#syncTokens();
  }

  #showImage(on) {
    const pv = this.element?.querySelector(".tqr-preview");
    if ( !pv ) return;
    pv.querySelector("img").hidden = !on;
    const none = pv.querySelector(".tqr-none");
    none.hidden = on;
    none.textContent = this.cfg.src ? "Imagem não encontrada" : "Sem imagem";
  }

  #sync() {
    const root = this.element;
    if ( !root ) return;
    const c = this.cfg;
    const pv = root.querySelector(".tqr-preview");
    pv.style.setProperty("--anchor", c.anchorY);
    pv.style.setProperty("--scale", c.scale);
    pv.style.setProperty("--flip", c.mirror ? -1 : 1);
    for ( const key of ["scale", "anchorY"] ) {
      root.querySelector(`[name=${key}]`).value = c[key];
      root.querySelector(`[data-out=${key}]`).textContent = dec(c[key]);
    }
    const src = root.querySelector("[name=src]");
    if ( src.value !== c.src ) src.value = c.src;
    for ( const b of root.querySelectorAll("[data-scale]") ) b.setAttribute("aria-pressed", String(Number(b.dataset.scale) === c.scale));
    const img = pv.querySelector("img");
    if ( img.getAttribute("src") !== c.src ) {
      if ( c.src ) img.setAttribute("src", c.src);
      else {
        img.removeAttribute("src");
        this.#showImage(false);
      }
    }
  }

  #syncTokens() {
    const tokens = ownedSelected();
    const line = this.element?.querySelector(".tqr-tokens");
    if ( !line ) return;
    line.textContent = tokens.length ? `${tokens.length === 1 ? "Token" : `${tokens.length} tokens`}: ${tokens.map(t => t.name).join(", ")}` : "Nenhum token seu selecionado no mapa.";
    for ( const b of this.element.querySelectorAll("[data-action=apply], [data-action=reset]") ) b.disabled = !tokens.length;
  }

  static #onPreset(event, target) {
    this.cfg.scale = Number(target.dataset.scale) || 1;
    this.#sync();
  }

  static #onBrowse() {
    const FP = foundry.applications.apps.FilePicker.implementation;
    new FP({ type: "image", current: this.cfg.src, callback: path => {
      this.cfg.src = path;
      this.#sync();
    } }).render({ force: true });
  }

  static async #onApply() {
    const cfg = { ...this.cfg };
    if ( !cfg.src ) return ui.notifications.warn(`${MODULE_TITLE}: escolha a imagem.`);
    const tokens = ownedSelected();
    if ( !tokens.length ) return ui.notifications.warn(`${MODULE_TITLE}: selecione no mapa um token seu primeiro.`);
    await updateTokens(tokens, t => miniPatch(cfg, t));
    if ( cfg.prototype ) await updatePrototypes(tokens, proto => miniPatch(cfg, proto));
    ui.notifications.info(`${MODULE_TITLE}: aplicado em ${tokens.length === 1 ? "1 token" : `${tokens.length} tokens`}.`);
  }

  static async #onReset() {
    const tokens = ownedSelected();
    if ( !tokens.length ) return ui.notifications.warn(`${MODULE_TITLE}: selecione no mapa um token seu primeiro.`);
    await updateTokens(tokens, normalPatch);
    if ( this.cfg.prototype ) await updatePrototypes(tokens, proto => (proto?.flags?.[MODULE_ID]?.mini ? normalPatch(proto) : null));
    await this.close();
  }
}

export function onRenderTokenHUD(hud, html) {
  const token = hud.document ?? hud.object?.document;
  if ( !token?.isOwner ) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.right") ?? root?.querySelector(".col");
  if ( !col || col.querySelector(".tqr-hud") ) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "control-icon tqr-hud";
  btn.dataset.tooltip = MODULE_TITLE;
  btn.setAttribute("aria-label", MODULE_TITLE);
  btn.innerHTML = `<i class="tqr-ic tqr-ic-scaling"></i>`;
  btn.addEventListener("click", guard(ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const obj = token.object;
    if ( obj && !obj.controlled ) obj.control?.({ releaseOthers: true });
    return ResizeApp.open();
  }, "HUD"));
  col.appendChild(btn);
}
