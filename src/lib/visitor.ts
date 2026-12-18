const visitorKey = "starkforge.visitor.v1";
const creatorKey = "starkforge.creator.v1";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode can block storage; session still works without persistence.
  }
}

export function visitorId() {
  const existing = read(visitorKey);
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
  const id = crypto.randomUUID();
  write(visitorKey, id);
  return id;
}

export function creatorName(fallback = "Oyuncu") {
  return read(creatorKey)?.trim() || fallback;
}

export function saveCreatorName(name: string) {
  const value = name.trim().slice(0, 32);
  if (value.length >= 2) write(creatorKey, value);
  return value;
}
