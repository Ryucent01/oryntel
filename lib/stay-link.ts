const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stayPath = /^\/stay\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/;
const storageKey = "oryntel:remembered-stay";

export function stayToken(hash: string) {
  const token = new URLSearchParams(hash.slice(1)).get("stay");
  return token && tokenPattern.test(token) ? token : "";
}

export function parseStayLink(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    const token = stayToken(url.hash);
    if (url.origin !== origin || !stayPath.test(url.pathname) || !token) return null;
    return `${url.pathname.replace(/\/$/, "")}#stay=${token}`;
  } catch {
    return null;
  }
}

export function rememberedStay() {
  try {
    return parseStayLink(localStorage.getItem(storageKey) ?? "", window.location.origin);
  } catch {
    return null;
  }
}

export function saveStay(path: string) {
  localStorage.setItem(storageKey, path);
}

export function forgetStay(path: string) {
  try {
    if (rememberedStay() === path) localStorage.removeItem(storageKey);
  } catch {
    // Storage may be unavailable in this browser.
  }
}
