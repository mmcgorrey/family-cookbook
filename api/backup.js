// Nightly backup of the whole cookbook.
//
// Vercel runs this once a day (see "crons" in vercel.json). It copies every
// recipe, collection and household document into a dated snapshot inside the
// same database, and removes snapshots older than KEEP_DAYS.
//
//   backups/2026-12-09        summary: when, how many recipes, how many parts
//   backups/2026-12-09_p0..n  the data itself, as JSON text split into parts
//
// To restore, open the day you want, join the parts' `data` fields in order
// and JSON.parse the result: { recipes, collections, households }, each a list
// of { id, fields } in Firestore's own format.

const PROJECT = "family-cookbook-7e949";
const API_KEY = "AIzaSyAY2sQVTQZ5o9BLzb3CTnagqiICVtP6jDY"; // the same public web key the app uses
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/${ROOT}`;
const KEEP_DAYS = 30;
const PART_CHARS = 400000; // comfortably under Firestore's 1 MB document limit

async function listAll(name) {
  const docs = [];
  let pageToken = "";
  do {
    const url = `${BASE}/${name}?pageSize=300&key=${API_KEY}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Reading ${name} failed: ${res.status}`);
    const json = await res.json();
    (json.documents || []).forEach((d) => docs.push({ id: d.name.split("/").pop(), fields: d.fields || {} }));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return docs;
}

async function commit(writes) {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents:commit?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ writes }),
  });
  if (!res.ok) throw new Error(`Writing the backup failed: ${res.status} ${await res.text()}`);
}

export default async function handler(req, res) {
  try {
    const [recipes, collections, households] = await Promise.all([
      listAll("recipes"), listAll("collections"), listAll("households"),
    ]);
    if (recipes.length === 0) {
      // Never let an empty or unreachable library overwrite a good snapshot.
      return res.status(200).json({ ok: false, skipped: "no recipes found" });
    }

    const day = new Date().toISOString().slice(0, 10);
    const payload = JSON.stringify({ recipes, collections, households });
    const parts = [];
    for (let i = 0; i < payload.length; i += PART_CHARS) parts.push(payload.slice(i, i + PART_CHARS));

    // Each part is its own write so no single request gets too large.
    for (let i = 0; i < parts.length; i += 1) {
      await commit([{ update: { name: `${ROOT}/backups/${day}_p${i}`, fields: { data: { stringValue: parts[i] } } } }]);
    }
    await commit([{
      update: {
        name: `${ROOT}/backups/${day}`,
        fields: {
          createdAt: { timestampValue: new Date().toISOString() },
          recipes: { integerValue: String(recipes.length) },
          collections: { integerValue: String(collections.length) },
          households: { integerValue: String(households.length) },
          parts: { integerValue: String(parts.length) },
          chars: { integerValue: String(payload.length) },
        },
      },
    }]);

    // Drop snapshots older than KEEP_DAYS.
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
    const old = (await listAll("backups")).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d.id) && d.id.slice(0, 10) < cutoff);
    for (let i = 0; i < old.length; i += 100) {
      await commit(old.slice(i, i + 100).map((d) => ({ delete: `${ROOT}/backups/${d.id}` })));
    }

    return res.status(200).json({ ok: true, day, recipes: recipes.length, collections: collections.length, parts: parts.length, pruned: old.length });
  } catch (e) {
    console.error("Backup failed:", e);
    return res.status(500).json({ ok: false, error: String(e.message || e) });
  }
}
