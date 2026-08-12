const fields = {
  enabled: document.querySelector("#enabled"),
  blockPopups: document.querySelector("#blockPopups"),
  cleanOverlays: document.querySelector("#cleanOverlays"),
  youtubeClean: document.querySelector("#youtubeClean"),
  strictMode: document.querySelector("#strictMode")
};

const allowlistInput = document.querySelector("#allowlist");
const saveButton = document.querySelector("#save");
const savedLabel = document.querySelector("#saved");

let settings = null;

init();

saveButton.addEventListener("click", async () => {
  const next = {
    ...settings,
    enabled: fields.enabled.checked,
    blockPopups: fields.blockPopups.checked,
    cleanOverlays: fields.cleanOverlays.checked,
    youtubeClean: fields.youtubeClean.checked,
    strictMode: fields.strictMode.checked,
    allowlist: parseAllowlist(allowlistInput.value)
  };

  const response = await chrome.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    settings: next
  });

  settings = response.settings;
  render();
  savedLabel.textContent = "Guardado";
  window.setTimeout(() => {
    savedLabel.textContent = "";
  }, 1600);
});

async function init() {
  const state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  settings = state.settings;
  render();
}

function render() {
  for (const [key, input] of Object.entries(fields)) {
    input.checked = Boolean(settings[key]);
  }

  allowlistInput.value = settings.allowlist.join("\n");
}

function parseAllowlist(value) {
  return [...new Set(
    value
      .split(/\r?\n/)
      .map((line) => normalizeHostname(line))
      .filter(Boolean)
  )].sort();
}

function normalizeHostname(value) {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";

  try {
    return new URL(text.includes("://") ? text : `https://${text}`).hostname.replace(/^www\./, "");
  } catch {
    return text.replace(/^\.+|\.+$/g, "").replace(/^www\./, "");
  }
}
