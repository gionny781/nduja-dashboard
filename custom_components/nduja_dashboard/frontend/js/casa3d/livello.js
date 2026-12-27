/* 'Nduja Dashboard — 🧪 Casa 3D: le scelte della vista di questo dispositivo, senza three.js (così la pagina decide tra 3D e 2D
   senza scaricare il motore 3D). Livelli: «alta» (PC), «semplice» (tablet e telefoni), «2d» (la pianta della parte 1, la riserva).
   In automatico si parte dal dispositivo; se poi la 3D va sotto i 30 fotogrammi al secondo, vista3d.js scende di un livello (c3qAuto). */
import { sGet, leggera } from "../core.js";

export const LIV = ["alta", "semplice", "2d"];
let GL = null;
/** il browser sa disegnare in WebGL? (una volta sola) */
export function webgl() {
  if (GL == null) { try { const c = document.createElement("canvas"); GL = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { GL = false; } }
  return GL;
}
export const senzaWebgl = () => { GL = false; };
/** auto | alta | semplice | 2d (scelta in ⚙️) */
export const qualitaScelta = () => ["auto", ...LIV].includes(sGet("c3q")) ? sGet("c3q") : "auto";
export function autoIniziale() {
  const tocco = (() => { try { return matchMedia("(pointer: coarse)").matches; } catch { return false; } })();
  if (leggera() || tocco || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4) return "semplice";
  return "alta";
}
/** il livello in uso: quello scelto, oppure in automatico quello deciso per questo dispositivo (anche dopo aver misurato gli fps) */
export function qualita() {
  if (!webgl()) return "2d";
  const q = qualitaScelta(); if (q !== "auto") return q;
  return LIV.includes(sGet("c3qAuto")) ? sGet("c3qAuto") : autoIniziale();
}
/** tagliata | intera | pavimenti */
export const modoMuri = () => ["tagliata", "intera", "pavimenti"].includes(sGet("c3muri")) ? sGet("c3muri") : "tagliata";
export const riquadroAcceso = k => sGet("c3rq_" + k) !== "0";
/** ☀️ sole, luna e stelle nel cielo dietro la casa (0.8.28, #44; acceso di partenza) */
export const cieloAcceso = () => sGet("c3cielo") !== "0";
/** 〰 l'arco del giro del sole e della luna nel cielo (0.8.49, #54; spento di partenza) */
export const arcoAcceso = () => sGet("c3arco") === "1";
