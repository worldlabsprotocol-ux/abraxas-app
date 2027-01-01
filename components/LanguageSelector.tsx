// FILE: components/LanguageSelector.tsx
// Language selector. English by default. Translation is opt-in only.
// Fixes: stale googtrans cookies, failed English reset, browser auto-translate flash.
"use client";

import { useState, useEffect, useId, useRef } from "react";
import {
  applyGoogleTranslateLanguage,
  clearGoogleTranslateCookies,
  pinEnglishCookies,
  readLanguagePreference,
  resetToEnglish,
  setDocumentLanguage,
  writeLanguagePreference,
} from "@/lib/i18n/googleTranslate";
import { ABRAXAS_FONT_SANS, ABRAXAS_FONT_MONO } from "@/lib/abraxasTypography";
import { PUBLIC_LOCALE_OPTIONS, publicLocaleByCode } from "@/lib/i18n/publicLocaleOptions";

const FONT = ABRAXAS_FONT_SANS;
const MONO = ABRAXAS_FONT_MONO;

type Lang = (typeof PUBLIC_LOCALE_OPTIONS)[number];

const LANGS: Lang[] = PUBLIC_LOCALE_OPTIONS;

declare global {
  interface Window {
    google?: { translate: { TranslateElement: new (cfg: object, id: string) => unknown } };
    googleTranslateElementInit?: () => void;
  }
}

function langFromPreference(code: string): Lang {
  return publicLocaleByCode(code) as Lang;
}

const preferenceChanged = "abraxas:language-changed";

function ensureTranslationWidget() {
  if (document.getElementById("abraxas-gt-script")) return;
  const root = document.createElement("div");
  root.id = "abraxas-gt-root";
  root.setAttribute("aria-hidden", "true");
  root.style.cssText = "position:fixed;bottom:0;left:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none";
  document.body.appendChild(root);
  window.googleTranslateElementInit = () => {
    if (!window.google?.translate?.TranslateElement) return;
    new window.google.translate.TranslateElement({
      pageLanguage: "en",
      includedLanguages: LANGS.map(language => language.code).join(","),
      autoDisplay: false,
      layout: 0,
    }, root.id);
  };

  const script = document.createElement("script");
  script.id = "abraxas-gt-script";
  script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  script.async = true;
  script.addEventListener("error", () => {
    script.remove();
    root.remove();
  }, { once: true });
  document.body.appendChild(script);
}

function updatePreference(code: string) {
  writeLanguagePreference(code);
  setDocumentLanguage(code);
  if (code === "en") {
    clearGoogleTranslateCookies();
    pinEnglishCookies();
  }
  window.dispatchEvent(new Event(preferenceChanged));
}

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<Lang>(LANGS[0]);
  const [notice, setNotice] = useState("");
  const menuId = useId();
  const [busy, setBusy] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, right: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const syncPreference = () => setCurrent(langFromPreference(readLanguagePreference()));
    syncPreference();
    window.addEventListener(preferenceChanged, syncPreference);
    return () => window.removeEventListener(preferenceChanged, syncPreference);
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector("button")?.focus();
    const outside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!btnRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      btnRef.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    const pref = langFromPreference(readLanguagePreference()).code;
    if (pref === "en" || document.documentElement.lang === pref) return;
    ensureTranslationWidget();
    setDocumentLanguage(pref);
    void applyGoogleTranslateLanguage(pref).then(ok => {
      if (!ok && readLanguagePreference() === pref) {
        updatePreference("en");
        setNotice("Translation is unavailable. Showing English.");
      }
    });
  }, []);

  function openDropdown() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setDropPos({
        top: r.bottom + 6,
        right: Math.max(8, window.innerWidth - r.right),
      });
    }
    setOpen(o => !o);
  }

  async function pick(lang: Lang) {
    setOpen(false);
    if (lang.code === current.code && lang.code === readLanguagePreference()) return;

    setNotice("");
    setBusy(true);
    if (lang.code === "en") {
      await resetToEnglish();
      updatePreference("en");
      window.location.reload();
      return;
    }

    ensureTranslationWidget();
    updatePreference(lang.code);
    const ok = await applyGoogleTranslateLanguage(lang.code);
    if (!ok) {
      updatePreference("en");
      setNotice("Translation is unavailable. Showing English.");
      setOpen(true);
    }
    setBusy(false);
  }

  return (
    <>
      <style>{`
        .goog-te-banner-frame{display:none!important}
        .skiptranslate iframe{display:none!important;visibility:hidden!important}
        body{top:0!important;position:static!important}
        .goog-te-gadget{font-size:0!important;color:transparent!important}
        .goog-te-gadget a{display:none!important}
        .goog-te-gadget .goog-te-combo{display:none!important}
        #goog-gt-tt,.goog-te-balloon-frame{display:none!important}
        .goog-text-highlight{background:none!important;box-shadow:none!important}
        html.translated-ltr, html.translated-rtl { top: 0 !important; }
      `}</style>

      <button
        ref={btnRef}
        type="button"
        onClick={openDropdown}
        disabled={busy}
        className={compact ? "notranslate abx-interactive abr-nav-lang-compact" : "notranslate abx-interactive"}
        style={{
          padding: "0.4rem 0.75rem",
          borderRadius: 999,
          flexShrink: 0,
          border: "1px solid var(--border)",
          background: "var(--surface-raised)",
          color: "var(--text-primary)",
          fontFamily: FONT,
          fontSize: "0.78rem",
          fontWeight: 700,
          cursor: busy ? "wait" : "pointer",
          display: "flex",
          alignItems: "center",
          gap: "0.4rem",
          whiteSpace: "nowrap",
          lineHeight: 1,
          minHeight: 40,
          opacity: busy ? 0.7 : 1,
        }}
        aria-label="Change language"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={busy || undefined}
      >
        <span style={{
          fontFamily: MONO,
          fontSize: "0.58rem",
          fontWeight: 800,
          letterSpacing: "0.08em",
          padding: "0.2rem 0.45rem",
          borderRadius: 6,
          border: "1px solid var(--border)",
          color: "var(--accent)",
          background: "rgba(232,197,71,0.08)",
        }}>
          {current.badge}
        </span>
        {compact ? null : (
          <span style={{ letterSpacing: "0.06em" }}>
            {current.code === "zh-CN" ? "ZH" : current.code.toUpperCase()}
          </span>
        )}
        <span style={{ color: "var(--accent)", fontSize: "0.65rem", marginLeft: 1 }}>▾</span>
      </button>

      {notice && <span role="status" className="sr-only">{notice}</span>}

      {open && (
        <div
          ref={panelRef}
          className="notranslate"
          id={menuId}
          role="group"
          aria-label="Choose a display language"
          style={{
            position: "fixed",
            top: dropPos.top,
            right: dropPos.right,
            width: "min(15rem, calc(100vw - 16px))",
            maxHeight: `calc(100dvh - ${dropPos.top + 8}px)`,
            overflowY: "auto",
            background: "var(--surface-raised)",
            border: "1px solid var(--border-strong)",
            borderRadius: 14,
            padding: "0.375rem",
            boxShadow: "var(--shadow-card)",
            zIndex: 99999,
          }}
        >
          <div style={{
            padding: "0.45rem 0.875rem 0.35rem",
            fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)",
          }}>
            English is the original text. Automatic translation may leave some labels in English.
          </div>
          {notice && <p style={{ paddingInline: "0.875rem", fontSize: "0.75rem" }}>{notice}</p>}
          {LANGS.map(lang => {
            const active = lang.code === current.code;
            const beta = lang.tier === "auto_translate_beta";
            return (
              <button
                key={lang.code}
                type="button"
                aria-pressed={active}
                lang={lang.code}
                onClick={() => void pick(lang)}
                style={{
                  width: "100%", padding: "0.625rem 0.875rem", borderRadius: 10,
                  border: "none", background: active ? "rgba(232,197,71,0.12)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-primary)",
                  fontFamily: FONT, fontSize: "0.86rem", fontWeight: active ? 700 : 500,
                  cursor: "pointer", display: "flex", alignItems: "center",
                  gap: "0.75rem", textAlign: "left", minHeight: 44,
                }}
              >
                <span style={{
                  fontFamily: MONO,
                  fontSize: "0.58rem",
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  padding: "0.2rem 0.4rem",
                  borderRadius: 6,
                  border: "1px solid var(--border)",
                  color: active ? "var(--accent)" : "var(--text-muted)",
                  background: active ? "rgba(232,197,71,0.08)" : "transparent",
                }}>
                  {lang.badge}
                </span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{lang.name}</span>
                  {beta ? (
                    <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: 500 }}>
                      Auto-translate (beta)
                    </span>
                  ) : null}
                </span>
                {active && <span style={{ color: "var(--accent)", fontWeight: 900, fontSize: "0.8rem" }}>✓</span>}
              </button>
            );
          })}
          <div style={{ height: 1, background: "var(--border)", margin: "0.375rem 0" }} />
          <div style={{ padding: "0.4rem 0.875rem", fontFamily: MONO,
                         fontSize: "0.58rem", color: "var(--text-muted)",
                         letterSpacing: "0.06em" }}>
            Powered by Google Translate
          </div>
        </div>
      )}
    </>
  );
}
