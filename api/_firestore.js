// Minimal Firestore access for the serverless functions, over the REST API.
// (Files starting with "_" are helpers, not endpoints.)

const PROJECT = "family-cookbook-7e949";
const API_KEY = "AIzaSyAY2sQVTQZ5o9BLzb3CTnagqiICVtP6jDY"; // the same public web key the app uses
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "object") return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
export function toFields(obj) {
  const fields = {};
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined) fields[k] = toValue(v); });
  return fields;
}
export function fromValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export function fromFields(fields) {
  const out = {};
  Object.entries(fields || {}).forEach(([k, v]) => { out[k] = fromValue(v); });
  return out;
}

async function request(url, options) {
  const res = await fetch(url, options);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Database request failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** All documents in a collection, as plain objects. */
export async function listDocs(name) {
  const docs = [];
  let pageToken = "";
  do {
    const json = await request(`${BASE}/${name}?pageSize=300&key=${API_KEY}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
    (json?.documents || []).forEach((d) => docs.push({ _id: d.name.split("/").pop(), ...fromFields(d.fields) }));
    pageToken = json?.nextPageToken || "";
  } while (pageToken);
  return docs;
}

/** One document as a plain object, or null when it does not exist. */
export async function getDoc(path) {
  const json = await request(`${BASE}/${path}?key=${API_KEY}`);
  return json ? fromFields(json.fields) : null;
}

/** Create or replace a whole document. */
export async function setDoc(path, data) {
  return request(`${BASE}/${path}?key=${API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFields(data) }),
  });
}

/** Change only the named top-level fields of a document. */
export async function updateDoc(path, data) {
  const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  return request(`${BASE}/${path}?key=${API_KEY}&${mask}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFields(data) }),
  });
}

export async function deleteDoc(path) {
  const res = await fetch(`${BASE}/${path}?key=${API_KEY}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Delete failed (${res.status})`);
}
