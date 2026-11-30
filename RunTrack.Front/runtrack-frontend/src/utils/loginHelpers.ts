import { useEffect, useState } from "react";

/** True cuando algo lleva cargando más de `ms` (para avisar que el servidor se está despertando). */
export function useSlowHint(loading: boolean, ms = 6000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [loading, ms]);
  return slow;
}

/**
 * Navegadores dentro de otras apps (Instagram, Facebook, TikTok…). Google no permite
 * iniciar sesión ahí: la ventana queda cargando o muestra un error.
 */
export function inAppBrowserName(ua = navigator.userAgent): string | null {
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "Facebook";
  if (/musical_ly|TikTok|BytedanceWebview/i.test(ua)) return "TikTok";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/Line\//i.test(ua)) return "LINE";
  if (/Twitter/i.test(ua)) return "X / Twitter";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/; wv\)/.test(ua) && /Android/i.test(ua)) return "otra app";
  return null;
}

// Cuenta de Google elegida que todavía no estaba vinculada: se guarda un rato para
// vincularla apenas el runner ingresa su DNI, sin tener que volver a elegirla.
const PENDING_KEY = "runtrack_pending_google";
const PENDING_TTL_MS = 30 * 60 * 1000;

export function savePendingGoogle(credential: string) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ credential, at: Date.now() }));
  } catch {
    /* sin almacenamiento: se elige de nuevo en el paso 2 */
  }
}

export function takePendingGoogle(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    if (!raw) return null;
    const { credential, at } = JSON.parse(raw) as { credential: string; at: number };
    return Date.now() - at < PENDING_TTL_MS ? credential : null;
  } catch {
    return null;
  }
}

export function peekPendingGoogleEmail(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const { credential, at } = JSON.parse(raw) as { credential: string; at: number };
    if (Date.now() - at >= PENDING_TTL_MS) return null;
    return emailFromCredential(credential);
  } catch {
    return null;
  }
}

/** Correo dentro del token de Google (solo para mostrarlo; la API lo valida de verdad). */
export function emailFromCredential(credential: string): string | null {
  try {
    const payload = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(decodeURIComponent(escape(atob(payload)))) as { email?: string };
    return json.email ?? null;
  } catch {
    return null;
  }
}
