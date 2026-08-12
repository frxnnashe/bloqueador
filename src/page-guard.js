(() => {
  const DEFAULT_SETTINGS = {
    enabled: true,
    blockPopups: true,
    strictMode: false,
    allowlist: []
  };

  const AD_KEYWORDS = [
    "ad",
    "ads",
    "advert",
    "anuncio",
    "clickunder",
    "onclick",
    "pop",
    "popup",
    "popunder",
    "tabunder"
  ];

  let settings = { ...DEFAULT_SETTINGS };
  const currentHost = normalizeHostname(location.hostname);
  const contextHost = getContextHostname();
  const nativeOpen = window.open;

  window.addEventListener("bloqueador:settings", (event) => {
    settings = {
      ...DEFAULT_SETTINGS,
      ...(event.detail || {}),
      allowlist: Array.isArray(event.detail?.allowlist) ? event.detail.allowlist : []
    };
  });

  try {
    window.open = new Proxy(nativeOpen, {
      apply(target, thisArg, args) {
        if (!isActive()) {
          return Reflect.apply(target, thisArg, args);
        }

        const targetUrl = String(args[0] || "");
        if (shouldAllowWindowOpen(targetUrl)) {
          return Reflect.apply(target, thisArg, args);
        }

        window.dispatchEvent(new CustomEvent("bloqueador:blocked-popup"));
        return createBlockedWindowProxy(targetUrl);
      }
    });
  } catch {
    return;
  }

  document.addEventListener(
    "click",
    (event) => {
      if (!isActive() || isCompatibleContext()) return;

      const anchor = event.target?.closest?.("a[target='_blank']");
      if (!anchor) return;

      const href = anchor.href || "";
      const sameHost = getHostname(href) === currentHost;
      if (sameHost) return;

      if (looksLikePopupTarget(anchor, href)) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("bloqueador:blocked-popup"));
      }
    },
    false
  );

  function isActive() {
    return settings.enabled && settings.blockPopups;
  }

  function isCompatibleContext() {
    return isAllowed(currentHost, settings.allowlist) || isAllowed(contextHost, settings.allowlist);
  }

  function shouldAllowWindowOpen(targetUrl) {
    const targetHost = getHostname(targetUrl);
    if (!targetHost) return false;
    if (targetHost === currentHost) return true;
    return isAllowed(targetHost, settings.allowlist);
  }

  function looksLikePopupTarget(anchor, href) {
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

    return AD_KEYWORDS.some((keyword) => sourceHasKeyword(text, keyword));
  }

  function createBlockedWindowProxy(targetUrl) {
    const fakeLocation = {
      href: "about:blank",
      assign() {},
      replace() {},
      reload() {},
      toString() {
        return "about:blank";
      }
    };

    return new Proxy(
      {
        closed: false,
        name: "",
        opener: window,
        location: fakeLocation,
        focus() {},
        blur() {},
        close() {
          this.closed = true;
        },
        postMessage() {},
        blockedUrl: targetUrl
      },
      {
        get(target, property) {
          if (property === "then") return undefined;
          return property in target ? target[property] : undefined;
        },
        set(target, property, value) {
          if (property === "location") {
            fakeLocation.href = String(value || "about:blank");
            return true;
          }

          target[property] = value;
          return true;
        }
      }
    );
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
})();
