import { DEFAULT_SETTINGS, getSettings, saveSettings } from "./defaults.js";

const BLOCKING_RULESET_IDS = ["core", "youtube"];
const ALLOWLIST_RULE_ID_START = 30000;
const ALLOWLIST_DOMAIN_LIMIT = 150;
const RULES_PER_ALLOWLIST_DOMAIN = 3;
const ALLOWLIST_RULE_LIMIT = ALLOWLIST_DOMAIN_LIMIT * RULES_PER_ALLOWLIST_DOMAIN;
const NETWORK_RESOURCE_TYPES = [
  "sub_frame",
  "stylesheet",
  "script",
  "image",
  "font",
  "object",
  "xmlhttprequest",
  "ping",
  "csp_report",
  "media",
  "websocket",
  "other"
];

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.sync.get("settings");
  if (!current.settings) {
    await saveSettings(DEFAULT_SETTINGS);
  }

  const settings = await getSettings();
  await applyRulesetState(settings.enabled);
  await updateAllowlistRules(settings.allowlist);
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await getSettings();
  await applyRulesetState(settings.enabled);
  await updateAllowlistRules(settings.allowlist);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !changes.settings) return;
  applyRulesetState(Boolean(changes.settings.newValue?.enabled));
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;

  if (message.type === "GET_STATE") {
    handleGetState(message.tabId ?? sender.tab?.id).then(sendResponse);
    return true;
  }

  if (message.type === "SAVE_SETTINGS") {
    handleSaveSettings(message.settings).then(sendResponse);
    return true;
  }

  if (message.type === "TOGGLE_SITE") {
    handleToggleSite(message.hostname).then(sendResponse);
    return true;
  }

  return false;
});

async function handleGetState(tabId) {
  const settings = await getSettings();
  let tab = null;

  if (typeof tabId === "number") {
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      tab = null;
    }
  }

  const hostname = getHostname(tab?.url);

  return {
    settings,
    tab: {
      id: tab?.id ?? null,
      url: tab?.url ?? "",
      hostname,
      allowed: hostname ? isAllowed(hostname, settings.allowlist) : false
    }
  };
}

async function handleSaveSettings(nextSettings) {
  const settings = await saveSettings(nextSettings || {});
  await applyRulesetState(settings.enabled);
  await updateAllowlistRules(settings.allowlist);
  await notifyTabs();
  return { settings };
}

async function handleToggleSite(hostname) {
  const normalized = normalizeHostname(hostname);
  const settings = await getSettings();

  if (!normalized) {
    return { settings };
  }

  const allowlist = isAllowed(normalized, settings.allowlist)
    ? settings.allowlist.filter((item) => item !== normalized)
    : [...settings.allowlist, normalized].sort();

  const next = await saveSettings({ ...settings, allowlist });
  await updateAllowlistRules(next.allowlist);
  await notifyTabs();

  return { settings: next };
}

async function applyRulesetState(enabled) {
  const options = enabled
    ? { enableRulesetIds: BLOCKING_RULESET_IDS, disableRulesetIds: [] }
    : { enableRulesetIds: [], disableRulesetIds: BLOCKING_RULESET_IDS };

  await chrome.declarativeNetRequest.updateEnabledRulesets(options);
}

async function updateAllowlistRules(allowlist) {
  const removeRuleIds = Array.from({ length: ALLOWLIST_RULE_LIMIT }, (_, index) => {
    return ALLOWLIST_RULE_ID_START + index;
  });

  const addRules = allowlist.slice(0, ALLOWLIST_DOMAIN_LIMIT).flatMap((domain, index) => {
    const id = ALLOWLIST_RULE_ID_START + index * RULES_PER_ALLOWLIST_DOMAIN;

    return [
      {
        id,
        priority: 100,
        action: { type: "allowAllRequests" },
        condition: {
          requestDomains: [domain],
          resourceTypes: ["main_frame"]
        }
      },
      {
        id: id + 1,
        priority: 100,
        action: { type: "allowAllRequests" },
        condition: {
          initiatorDomains: [domain],
          resourceTypes: ["sub_frame"]
        }
      },
      {
        id: id + 2,
        priority: 100,
        action: { type: "allow" },
        condition: {
          initiatorDomains: [domain],
          resourceTypes: NETWORK_RESOURCE_TYPES
        }
      }
    ];
  });

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules
  });
}

async function notifyTabs() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.id || !canMessageUrl(tab.url)) return;

      try {
        await chrome.tabs.sendMessage(tab.id, { type: "SETTINGS_UPDATED" });
      } catch {
        // Content scripts are unavailable in browser pages and some restricted documents.
      }
    })
  );
}

function canMessageUrl(url) {
  return /^https?:\/\//i.test(url || "");
}

function getHostname(url) {
  try {
    return normalizeHostname(new URL(url).hostname);
  } catch {
    return "";
  }
}

function normalizeHostname(hostname) {
  return String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "")
    .replace(/^www\./, "");
}

function isAllowed(hostname, allowlist) {
  return allowlist.some((allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`));
}
