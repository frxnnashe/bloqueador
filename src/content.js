const STORAGE_KEY = "settings";
const DEFAULT_SETTINGS = {
  enabled: true,
  blockPopups: true,
  cleanOverlays: true,
  youtubeClean: true,
  strictMode: false,
  allowlist: []
};

const AD_KEYWORDS = [
  "ad",
  "ads",
  "advert",
  "anuncio",
  "clickunder",
  "modal-ad",
  "overlay-ad",
  "pop",
  "popup",
  "popunder",
  "preroll",
  "sponsor",
  "tabunder"
];

const STRICT_KEYWORDS = [
  "casino",
  "promo",
  "subscribe",
  "telegram",
  "whatsapp"
];

const YOUTUBE_SELECTORS = [
  "ytd-display-ad-renderer",
  "ytd-promoted-sparkles-web-renderer",
  "ytd-promoted-video-renderer",
  "ytd-search-pyv-renderer",
  "ytd-ad-slot-renderer",
  "ytd-in-feed-ad-layout-renderer",
  "ytm-promoted-sparkles-web-renderer",
  "#player-ads",
  "#masthead-ad",
  ".ytp-ad-module",
  ".ytp-ad-overlay-container",
  ".video-ads"
];

let settings = { ...DEFAULT_SETTINGS };
let currentHost = "";
let contextHost = "";
let popupPatchInstalled = false;
let observer = null;
let sweepTimer = 0;
let removedCount = 0;

boot();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SETTINGS_UPDATED") {
    refreshSettings().then(() => {
      publishSettings();
      runSweep();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message?.type === "GET_CONTENT_STATS") {
    sendResponse({ removedCount });
  }

  return false;
});

async function boot() {
  currentHost = normalizeHostname(location.hostname);
  contextHost = getContextHostname();
  await refreshSettings();
  publishSettings();

  if (!isActive()) return;

  installClickGuard();
  installBlockedPopupCounter();
  runSweep();
  startObserver();
}

async function refreshSettings() {
  try {
    const data = await chrome.storage.sync.get(STORAGE_KEY);
    settings = {
      ...DEFAULT_SETTINGS,
      ...(data[STORAGE_KEY] || {})
    };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function isActive() {
  return settings.enabled;
}

function isCompatibleContext() {
  return isAllowed(currentHost, settings.allowlist) || isAllowed(contextHost, settings.allowlist);
}

function isSubFrame() {
  return window.top !== window;
}

function shouldCleanPage() {
  if (!settings.enabled || isCompatibleContext()) return false;
  return !isSubFrame() || settings.strictMode;
}

function shouldGuardLinks() {
  return settings.enabled && settings.blockPopups && !isCompatibleContext();
}

function publishSettings() {
  window.dispatchEvent(
    new CustomEvent("bloqueador:settings", {
      detail: {
        enabled: settings.enabled,
        blockPopups: settings.blockPopups,
        strictMode: settings.strictMode,
        allowlist: settings.allowlist,
        contextHost
      }
    })
  );
}

function installBlockedPopupCounter() {
  if (popupPatchInstalled) return;
  popupPatchInstalled = true;

  window.addEventListener("bloqueador:blocked-popup", () => {
    removedCount += 1;
  });
}

function installClickGuard() {
  document.addEventListener(
    "click",
    (event) => {
      if (!shouldGuardLinks()) return;

      const anchor = event.target?.closest?.("a[target='_blank']");
      if (!anchor) return;

      const href = anchor.href || "";
      const rel = String(anchor.rel || "").toLowerCase();
      const sameHost = getHostname(href) === currentHost;

      if (sameHost || rel.includes("noopener")) return;

      if (looksLikeAdTarget(anchor, href)) {
        event.preventDefault();
        removedCount += 1;
      }
    },
    false
  );
}

function startObserver() {
  if (observer || !document.documentElement) return;

  observer = new MutationObserver(() => {
    clearTimeout(sweepTimer);
    sweepTimer = window.setTimeout(runSweep, 250);
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

function runSweep() {
  if (!settings.enabled) return;

  if (settings.youtubeClean && isYouTube()) {
    removeSelectors(YOUTUBE_SELECTORS);
    skipYoutubeAds();
  }

  if (settings.cleanOverlays && shouldCleanPage() && (!isYouTube() || settings.strictMode)) {
    cleanSuspiciousElements();
  }
}

function removeSelectors(selectors) {
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      hideElement(element);
    }
  }
}

function skipYoutubeAds() {
  const skipButton = document.querySelector(
    ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button"
  );

  if (skipButton instanceof HTMLElement) {
    skipButton.click();
  }
}

function cleanSuspiciousElements() {
  const selectors = [
    "[id*='popup' i]",
    "[class*='popup' i]",
    "[id*='popunder' i]",
    "[class*='popunder' i]",
    "[id*='overlay' i]",
    "[class*='overlay' i]",
    "[id*='ad-' i]",
    "[class*='ad-' i]",
    "[id*='-ad' i]",
    "[class*='-ad' i]",
    "[id*='advert' i]",
    "[class*='advert' i]",
    "iframe[src*='ad' i]",
    "iframe[src*='pop' i]",
    "iframe[src*='promo' i]"
  ];

  if (settings.strictMode) {
    selectors.push("[id*='modal' i]", "[class*='modal' i]", "div[style*='z-index']");
  }

  const candidates = [];
  for (const selector of selectors) {
    candidates.push(...document.querySelectorAll(selector));
  }

  const seen = new Set();
  for (const element of candidates) {
    if (!(element instanceof HTMLElement) || seen.has(element)) continue;
    seen.add(element);

    if (isSuspiciousOverlay(element) || isSuspiciousAdElement(element)) {
      hideElement(element);
    }
  }

  restoreScroll();
}

function isSuspiciousOverlay(element) {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const area = rect.width * rect.height;
  const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
  const coversEnough = area / viewportArea > (settings.strictMode ? 0.2 : 0.35);
  const positioned = style.position === "fixed" || style.position === "absolute";
  const highLayer = Number.parseInt(style.zIndex, 10) >= 999;
  const hasKeyword = hasAdKeyword(element);
  const hasNoUsefulText = String(element.textContent || "").trim().length < 120;

  return positioned && coversEnough && (hasKeyword || (settings.strictMode && (highLayer || hasNoUsefulText)));
}

function isSuspiciousAdElement(element) {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (rect.width < 40 || rect.height < 25) return false;

  const hasKeyword = hasAdKeyword(element);
  if (!hasKeyword) return false;

  const isIframe = element.tagName === "IFRAME";
  const fixed = style.position === "fixed" || style.position === "sticky";
  const large = rect.width * rect.height > window.innerWidth * window.innerHeight * 0.08;
  const bannerShape = rect.width >= 250 && rect.height >= 40 && rect.height <= 260;

  return isIframe || fixed || large || bannerShape || settings.strictMode;
}

function hasAdKeyword(element) {
  const source = [
    element.id,
    element.className,
    element.getAttribute("aria-label"),
    element.hasAttribute("data-ad") ? "data-ad" : "",
    element.getAttribute("data-ad"),
    element.getAttribute("data-testid"),
    element.getAttribute("src")
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const keywords = settings.strictMode ? AD_KEYWORDS.concat(STRICT_KEYWORDS) : AD_KEYWORDS;
  return keywords.some((keyword) => sourceHasKeyword(source, keyword));
}

function hideElement(element) {
  if (element.dataset.bloqueadorHidden === "1") return;
  element.dataset.bloqueadorHidden = "1";
  element.style.setProperty("display", "none", "important");
  element.style.setProperty("visibility", "hidden", "important");
  element.style.setProperty("pointer-events", "none", "important");
  removedCount += 1;
}

function restoreScroll() {
  const html = document.documentElement;
  const body = document.body;

  for (const element of [html, body]) {
    if (!element) continue;
    const style = getComputedStyle(element);
    if (style.overflow === "hidden" || style.overflowY === "hidden") {
      element.style.setProperty("overflow", "auto", "important");
      element.style.setProperty("overflow-y", "auto", "important");
    }
  }
}

function looksLikeAdTarget(anchor, href) {
  const text = [
    anchor.id,
    anchor.className,
    anchor.getAttribute("aria-label"),
    anchor.getAttribute("onclick"),
    href
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return AD_KEYWORDS.concat(STRICT_KEYWORDS).some((keyword) => sourceHasKeyword(text, keyword));
}

function sourceHasKeyword(source, keyword) {
  if (keyword.length <= 3) {
    return new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword)}([^a-z0-9]|$)`, "i").test(source);
  }

  return source.includes(keyword);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isYouTube() {
  return currentHost === "youtube.com" || currentHost.endsWith(".youtube.com");
}

function getHostname(url) {
  try {
    return normalizeHostname(new URL(url, location.href).hostname);
  } catch {
    return "";
  }
}

function getContextHostname() {
  if (window.top === window) return currentHost;
  return getHostname(document.referrer) || currentHost;
}

function normalizeHostname(hostname) {
  return String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "")
    .replace(/^www\./, "");
}

function isAllowed(hostname, allowlist) {
  return (allowlist || []).some((allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`));
}
