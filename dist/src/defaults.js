export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  blockPopups: true,
  cleanOverlays: true,
  youtubeClean: true,
  strictMode: false,
  allowlist: []
});

export const STORAGE_KEY = "settings";

export async function getSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  return {
    ...DEFAULT_SETTINGS,
    ...(data[STORAGE_KEY] || {})
  };
}

export async function saveSettings(nextSettings) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...nextSettings,
    allowlist: Array.isArray(nextSettings.allowlist) ? nextSettings.allowlist : []
  };

  await chrome.storage.sync.set({ [STORAGE_KEY]: settings });
  return settings;
}
