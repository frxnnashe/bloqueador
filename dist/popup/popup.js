const enabledInput = document.querySelector("#enabled");
const siteLabel = document.querySelector("#site");
const statusLabel = document.querySelector("#status");
const removedLabel = document.querySelector("#removed");
const siteToggleButton = document.querySelector("#site-toggle");
const optionsButton = document.querySelector("#options");

let state = null;

init();

enabledInput.addEventListener("change", async () => {
  if (!state) return;
  state.settings.enabled = enabledInput.checked;
  await chrome.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    settings: state.settings
  });
  await reload();
});

siteToggleButton.addEventListener("click", async () => {
  if (!state?.tab.hostname) return;
  await chrome.runtime.sendMessage({
    type: "TOGGLE_SITE",
    hostname: state.tab.hostname
  });
  await reload();
});

optionsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

async function init() {
  await reload();
}

async function reload() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state = await chrome.runtime.sendMessage({ type: "GET_STATE", tabId: tab?.id });
  render();
  await loadStats();
}

async function loadStats() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) return;

  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_CONTENT_STATS" });
    const count = Number(response?.removedCount || 0);
    removedLabel.textContent = `${count} elementos ocultos en esta pestaña`;
  } catch {
    removedLabel.textContent = "Estadisticas disponibles al recargar la pagina";
  }
}

function render() {
  const { settings, tab } = state;
  enabledInput.checked = settings.enabled;
  siteLabel.textContent = tab.hostname || "Pagina interna de Chrome";

  if (!settings.enabled) {
    statusLabel.textContent = "Desactivado";
  } else if (tab.allowed) {
    statusLabel.textContent = "Modo compatible en este sitio";
  } else {
    statusLabel.textContent = "Activo";
  }

  siteToggleButton.disabled = !tab.hostname;
  siteToggleButton.textContent = tab.allowed ? "Quitar modo compatible" : "Modo compatible para este sitio";
}
