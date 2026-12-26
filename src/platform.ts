const memoryStore = new Map<string, string>();

export async function saveSetting(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Sandboxed iframe may block localStorage
  }
  try {
    if (window.pillowfort?.storage) {
      await window.pillowfort.storage.set(key, value);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function loadSetting(key: string): Promise<string | null> {
  try {
    if (window.pillowfort?.storage) {
      const val = await Promise.race([
        window.pillowfort.storage.get(key),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 350)),
      ]);
      if (val !== null) return val;
    }
  } catch {
    // Ignore pillowfort storage errors
  }
  try {
    const val = window.localStorage.getItem(key);
    if (val !== null) return val;
  } catch {
    // Ignore localStorage SecurityError in sandboxed iframes
  }
  return memoryStore.get(key) ?? null;
}
