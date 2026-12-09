// The cookbook's connector for Claude.
//
// This is a small MCP server (Model Context Protocol, the standard Claude uses
// for connectors). Adding https://<site>/api/mcp as a custom connector in
// Claude lets any chat search the cookbook, read and save recipes, log cooks,
// plan meals and save a run of show that appears in the app.
//
// It is stateless: every request is a single JSON-RPC message answered with
// JSON. There is no sign-in, matching the app itself.

import { normalizeRecipe } from "../src/amounts.js";
import { getDoc, listDocs, setDoc, updateDoc } from "./_firestore.js";

const SITE = "https://family-cookbook-orcin-seven.vercel.app";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MEAL_TYPES = ["Main", "Side", "Appetizer", "Dessert", "Drink"];
const VERDICTS = ["Make again", "Tweak it", "Not for us"];
const KITCHENS = ["colorado", "georgia"];
const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = [
  "This is the McGorrey family cookbook, used by Matt and Amy. The default kitchen is colorado; georgia belongs to Matt's parents, so only touch it when asked.",
  "Before suggesting or writing a recipe, search the cookbook and prefer or build on what is already there.",
  "When they like a recipe you gave them in chat, offer to save it with add_recipe. Ask before saving or changing anything.",
  "After they cook something, ask how it went and record the answer with log_cook.",
  "For a timed or multi-dish cook, save a run of show with save_cook_plan so it shows up in the app on their phones.",
  "Use US customary units, and give ingredient amounts as numbers (0.5, not \"1/2\").",
].join(" ");

// ─── Helpers ───
const uid = (prefix) => prefix + Math.random().toString(36).slice(2, 9);
const dateOnly = (ts) => (ts ? new Date(ts).toISOString().slice(0, 10) : null);
const recipeUrl = (id) => `${SITE}/recipe/${encodeURIComponent(id)}`;
const kitchenOf = (args) => (KITCHENS.includes(String(args.kitchen || "").toLowerCase()) ? args.kitchen.toLowerCase() : "colorado");

function fail(message) { const e = new Error(message); e.expected = true; return e; }

function dayOf(input) {
  const s = String(input || "").trim().toLowerCase();
  const day = DAYS.find((d) => d.toLowerCase() === s) || (s.length >= 3 && DAYS.find((d) => d.toLowerCase().startsWith(s)));
  if (!day) throw fail(`"${input}" is not a day of the week.`);
  return day;
}

async function loadRecipes() {
  return (await listDocs("recipes")).map(({ _id, ...r }) => normalizeRecipe({ id: _id, ...r }));
}

function findRecipe(recipes, { id, title }) {
  if (id) {
    const hit = recipes.find((r) => r.id === id);
    if (hit) return hit;
  }
  const t = String(title || "").trim().toLowerCase();
  if (t) {
    const exact = recipes.filter((r) => r.title.toLowerCase() === t);
    if (exact.length === 1) return exact[0];
    const partial = recipes.filter((r) => r.title.toLowerCase().includes(t));
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) throw fail(`Several recipes match "${title}": ${partial.slice(0, 6).map((r) => `${r.title} (${r.id})`).join("; ")}. Use the id.`);
  }
  throw fail(`No recipe found for ${id ? `id "${id}"` : `"${title}"`}. Use search_recipes to find it.`);
}

const summarize = (r) => ({
  id: r.id, title: r.title, meal_type: r.mealType, tags: r.tags,
  prep_time: r.prepTime, cook_time: r.cookTime, servings: r.servings,
  times_cooked: r.cookCount, last_cooked: dateOnly(r.lastCooked), url: recipeUrl(r.id),
});

const fullRecipe = (r) => ({
  ...summarize(r),
  description: r.description,
  ingredients: r.ingredients,
  steps: r.steps,
  sides: r.sides, drinks: r.drinks,
  notes: r.notes,
  cook_log: (Array.isArray(r.cookLog) ? r.cookLog : []).map((e) => ({ date: dateOnly(e.at), verdict: e.verdict || "", note: e.note || "" })),
  source: r.source || "",
});

function recipeFromArgs(args, base = {}) {
  const pick = (key, argKey = key) => (args[argKey] !== undefined ? { [key]: args[argKey] } : {});
  return normalizeRecipe({
    ...base,
    ...pick("title"), ...pick("description"), ...pick("mealType", "meal_type"), ...pick("servings"),
    ...pick("prepTime", "prep_time"), ...pick("cookTime", "cook_time"), ...pick("tags"),
    ...pick("ingredients"), ...pick("steps"), ...pick("sides"), ...pick("drinks"), ...pick("notes"),
  });
}

// ─── Tools ───
const recipeFields = {
  title: { type: "string" },
  description: { type: "string", description: "One or two sentences." },
  meal_type: { type: "string", enum: MEAL_TYPES },
  servings: { type: "number" },
  prep_time: { type: "string", description: "Like \"20 min\" or \"1 hr 15 min\"." },
  cook_time: { type: "string" },
  tags: { type: "array", items: { type: "string" }, description: "Short labels such as Chicken, Smoking, Quick Weeknight, Date Night." },
  ingredients: {
    type: "array",
    items: {
      type: "object",
      properties: {
        name: { type: "string" },
        amount: { type: ["number", "string", "null"], description: "A number (0.5 for 1/2). A string only for a range like \"2-3\". null when there is no amount." },
        unit: { type: "string", description: "cup, tbsp, tsp, lb, oz, cloves... Empty when there is none." },
      },
      required: ["name"],
    },
  },
  steps: { type: "array", items: { type: "string" }, description: "One instruction per item, without numbering." },
  sides: { type: "array", items: { type: "string" } },
  drinks: { type: "array", items: { type: "string" } },
  notes: { type: "string", description: "Cook notes: what worked, what to change." },
};
const kitchenField = { kitchen: { type: "string", enum: KITCHENS, description: "Defaults to colorado (Matt and Amy)." } };

const TOOLS = [
  {
    name: "search_recipes",
    description: "Search the family cookbook by words in the title, description or ingredients, optionally narrowed by meal type or tag. With no query it lists recipes. Use this before suggesting a recipe.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for, e.g. \"orzo\" or \"chicken thighs\"." },
        meal_type: { type: "string", enum: MEAL_TYPES },
        tag: { type: "string" },
        sort: { type: "string", enum: ["title", "recently_cooked", "most_cooked", "newest"] },
        limit: { type: "number", description: "Default 25, max 100." },
      },
    },
    readOnly: true,
    async run(args) {
      const recipes = await loadRecipes();
      const words = String(args.query || "").toLowerCase().split(/\s+/).filter(Boolean);
      const tag = String(args.tag || "").toLowerCase();
      let hits = recipes.filter((r) => {
        const hay = `${r.title} ${r.description} ${r.tags.join(" ")} ${r.ingredients.map((i) => i.name).join(" ")}`.toLowerCase();
        return words.every((w) => hay.includes(w))
          && (!args.meal_type || r.mealType === args.meal_type)
          && (!tag || r.tags.some((t) => t.toLowerCase() === tag));
      });
      const sorts = {
        title: (a, b) => a.title.localeCompare(b.title),
        recently_cooked: (a, b) => (b.lastCooked || 0) - (a.lastCooked || 0),
        most_cooked: (a, b) => (b.cookCount || 0) - (a.cookCount || 0),
        newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      };
      hits = hits.sort(sorts[args.sort] || sorts.title);
      const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 100);
      return { total_in_cookbook: recipes.length, matches: hits.length, recipes: hits.slice(0, limit).map(summarize) };
    },
  },
  {
    name: "get_recipe",
    description: "Get one recipe in full: ingredients, steps, notes and the log of past cooks. Give the id, or a title.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" } } },
    readOnly: true,
    async run(args) { return fullRecipe(findRecipe(await loadRecipes(), args)); },
  },
  {
    name: "add_recipe",
    description: "Save a new recipe to the cookbook. Ask the user before saving. Returns the link to the recipe in the app.",
    inputSchema: {
      type: "object",
      properties: { ...recipeFields, allow_duplicate: { type: "boolean", description: "Save even if a recipe with this title exists." } },
      required: ["title", "ingredients", "steps"],
    },
    async run(args) {
      const recipes = await loadRecipes();
      const twin = recipes.find((r) => r.title.toLowerCase() === String(args.title).trim().toLowerCase());
      if (twin && !args.allow_duplicate) throw fail(`"${twin.title}" is already in the cookbook (id ${twin.id}). Use update_recipe to change it, or pass allow_duplicate to save a second copy.`);
      const recipe = recipeFromArgs(args, {
        id: uid("r"), mealType: "Main", cookCount: 0, lastCooked: null, notes: "", rating: 0,
        createdAt: Date.now(), source: "claude",
      });
      recipe.title = recipe.title.trim();
      await setDoc(`recipes/${recipe.id}`, recipe);
      return { saved: true, ...summarize(recipe) };
    },
  },
  {
    name: "update_recipe",
    description: "Change parts of an existing recipe. Only the fields you pass are changed; ingredients and steps are replaced whole when given. Ask the user first.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, ...recipeFields }, required: ["id"] },
    async run(args) {
      const existing = findRecipe(await loadRecipes(), { id: args.id });
      const recipe = recipeFromArgs(args, existing);
      await setDoc(`recipes/${recipe.id}`, recipe);
      return { updated: true, ...fullRecipe(recipe) };
    },
  },
  {
    name: "log_cook",
    description: "Record that a recipe was cooked and how it went. Use after asking the user how it turned out. The note appears in the recipe's Notes tab.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" }, title: { type: "string" },
        verdict: { type: "string", enum: VERDICTS },
        note: { type: "string", description: "What they said, in their words: what worked, what to change." },
        date: { type: "string", description: "YYYY-MM-DD if it was not today." },
      },
    },
    async run(args) {
      const recipe = findRecipe(await loadRecipes(), args);
      const at = args.date ? new Date(`${args.date}T18:00:00`).getTime() : Date.now();
      if (!Number.isFinite(at)) throw fail(`"${args.date}" is not a date. Use YYYY-MM-DD.`);
      const cookLog = [...(Array.isArray(recipe.cookLog) ? recipe.cookLog : []), { at, verdict: args.verdict || "", note: String(args.note || "").trim() }];
      const patch = { cookCount: (recipe.cookCount || 0) + 1, lastCooked: Math.max(at, recipe.lastCooked || 0), cookLog };
      await updateDoc(`recipes/${recipe.id}`, patch);
      return { logged: true, title: recipe.title, times_cooked: patch.cookCount, url: recipeUrl(recipe.id) };
    },
  },
  {
    name: "get_meal_plan",
    description: "This week's meal plan for a kitchen: which recipes are on which day.",
    inputSchema: { type: "object", properties: { ...kitchenField } },
    readOnly: true,
    async run(args) {
      const kitchen = kitchenOf(args);
      const [plan, recipes] = await Promise.all([getDoc(`households/${kitchen}-mealplan`), loadRecipes()]);
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const days = {};
      DAYS.forEach((d) => { days[d] = ((plan?.days || {})[d] || []).filter((id) => byId.has(id)).map((id) => ({ id, title: byId.get(id).title })); });
      return { kitchen, days, url: `${SITE}/plan` };
    },
  },
  {
    name: "plan_meal",
    description: "Put recipes on a day of this week's meal plan. Adds to what is already there unless replace is true. Ask the user first.",
    inputSchema: {
      type: "object",
      properties: {
        ...kitchenField,
        day: { type: "string", description: "Monday through Sunday." },
        recipe_ids: { type: "array", items: { type: "string" } },
        replace: { type: "boolean", description: "Replace that day's recipes instead of adding. With an empty list this clears the day." },
      },
      required: ["day", "recipe_ids"],
    },
    async run(args) {
      const kitchen = kitchenOf(args);
      const day = dayOf(args.day);
      const [plan, recipes] = await Promise.all([getDoc(`households/${kitchen}-mealplan`), loadRecipes()]);
      const ids = (args.recipe_ids || []).map(String);
      const unknown = ids.filter((id) => !recipes.some((r) => r.id === id));
      if (unknown.length) throw fail(`Not in the cookbook: ${unknown.join(", ")}.`);
      const days = { ...(plan?.days || {}) };
      days[day] = args.replace ? ids : [...new Set([...(days[day] || []), ...ids])];
      await setDoc(`households/${kitchen}-mealplan`, { ...(plan || {}), days });
      return { kitchen, day, now_planned: days[day].map((id) => recipes.find((r) => r.id === id)?.title).filter(Boolean), url: `${SITE}/plan` };
    },
  },
  {
    name: "get_shopping_list",
    description: "The recipes currently in a kitchen's shopping list, with their ingredients.",
    inputSchema: { type: "object", properties: { ...kitchenField } },
    readOnly: true,
    async run(args) {
      const kitchen = kitchenOf(args);
      const [list, recipes] = await Promise.all([getDoc(`households/${kitchen}-shopping`), loadRecipes()]);
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const items = (list?.items || []).filter((i) => byId.has(i.id));
      return {
        kitchen,
        recipes: items.map((i) => ({ id: i.id, title: byId.get(i.id).title, servings: i.servings || byId.get(i.id).servings, ingredients: byId.get(i.id).ingredients })),
        url: `${SITE}/list`,
      };
    },
  },
  {
    name: "add_to_shopping_list",
    description: "Add recipes to a kitchen's shopping list. Amy manages this list closely, so ask before adding and never remove anything.",
    inputSchema: {
      type: "object",
      properties: { ...kitchenField, recipe_ids: { type: "array", items: { type: "string" } } },
      required: ["recipe_ids"],
    },
    async run(args) {
      const kitchen = kitchenOf(args);
      const [list, recipes] = await Promise.all([getDoc(`households/${kitchen}-shopping`), loadRecipes()]);
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const items = [...(list?.items || [])];
      const added = [];
      (args.recipe_ids || []).map(String).forEach((id) => {
        if (!byId.has(id)) throw fail(`Not in the cookbook: ${id}.`);
        if (!items.some((i) => i.id === id)) { items.push({ id, servings: byId.get(id).servings }); added.push(byId.get(id).title); }
      });
      if (added.length) await setDoc(`households/${kitchen}-shopping`, { ...(list || {}), items });
      return { kitchen, added, in_list: items.length, url: `${SITE}/list` };
    },
  },
  {
    name: "list_collections",
    description: "Collections are dishes they cook together, like a main with its sides. Go-To meals are the collections a kitchen has starred as regulars.",
    inputSchema: { type: "object", properties: { ...kitchenField } },
    readOnly: true,
    async run(args) {
      const kitchen = kitchenOf(args);
      const [cols, meta, recipes] = await Promise.all([listDocs("collections"), getDoc(`households/${kitchen}-meta`), loadRecipes()]);
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const goTo = meta?.goToIds || [];
      return {
        kitchen,
        collections: cols.map((c) => ({
          id: c.id || c._id, name: c.name, description: c.description || "", go_to: goTo.includes(c.id || c._id),
          recipes: (c.recipeIds || []).filter((id) => byId.has(id)).map((id) => ({ id, title: byId.get(id).title })),
        })).sort((a, b) => Number(b.go_to) - Number(a.go_to) || a.name.localeCompare(b.name)),
        url: `${SITE}/go-to`,
      };
    },
  },
  {
    name: "save_cook_plan",
    description: "Save a run of show: a timed, check-off schedule for a cook (a holiday dinner, a long smoke, several dishes landing together). It appears in the app under Plan, shared live between their phones. Pass an existing id to revise a plan, for example to re-time it when they are running late; steps already checked off stay checked when their task text is unchanged.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Only when revising an existing plan." },
        title: { type: "string", description: "Like \"Thanksgiving dinner\" or \"Saturday ribs\"." },
        date: { type: "string", description: "The day of the cook, YYYY-MM-DD." },
        serve_at: { type: "string", description: "When the food should be on the table, like \"6:00 PM\"." },
        steps: {
          type: "array",
          description: "In time order.",
          items: {
            type: "object",
            properties: {
              time: { type: "string", description: "Clock time like \"2:15 PM\"." },
              task: { type: "string", description: "What to do, one or two short sentences." },
              who: { type: "string", description: "Who does it, e.g. Matt, Amy, or Matt + Amy. Optional." },
              detail: { type: "string", description: "A short extra hint such as a target temperature. Optional." },
            },
            required: ["time", "task"],
          },
        },
        recipe_ids: { type: "array", items: { type: "string" }, description: "Cookbook recipes this plan uses." },
        notes: { type: "string" },
      },
      required: ["title", "steps"],
    },
    async run(args) {
      const existing = args.id ? await getDoc(`cookplans/${args.id}`) : null;
      if (args.id && !existing) throw fail(`No cook plan with id "${args.id}".`);
      const doneTasks = new Set((existing?.steps || []).filter((s) => existing.done?.[s.id]).map((s) => s.task));
      const steps = (args.steps || []).map((s, i) => ({
        id: `s${i + 1}`, time: String(s.time || "").trim(), task: String(s.task || "").trim(),
        who: String(s.who || "").trim(), detail: String(s.detail || "").trim(),
      })).filter((s) => s.task);
      if (steps.length === 0) throw fail("A cook plan needs at least one step.");
      const done = {};
      steps.forEach((s) => { if (doneTasks.has(s.task)) done[s.id] = true; });
      const plan = {
        id: existing?.id || uid("cp"),
        title: String(args.title).trim(),
        date: args.date || existing?.date || "",
        serveAt: args.serve_at ?? existing?.serveAt ?? "",
        steps, done,
        recipeIds: args.recipe_ids || existing?.recipeIds || [],
        notes: args.notes ?? existing?.notes ?? "",
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
        source: "claude",
      };
      await setDoc(`cookplans/${plan.id}`, plan);
      return { saved: true, id: plan.id, title: plan.title, steps: steps.length, kept_checked: Object.keys(done).length, url: `${SITE}/cook/${plan.id}` };
    },
  },
  {
    name: "get_cook_plans",
    description: "List saved cook plans, or pass an id to get one in full with which steps are checked off. Use this before re-timing a plan.",
    inputSchema: { type: "object", properties: { id: { type: "string" } } },
    readOnly: true,
    async run(args) {
      if (args.id) {
        const p = await getDoc(`cookplans/${args.id}`);
        if (!p) throw fail(`No cook plan with id "${args.id}".`);
        return {
          id: p.id, title: p.title, date: p.date, serve_at: p.serveAt, notes: p.notes, recipe_ids: p.recipeIds || [],
          steps: (p.steps || []).map((s) => ({ time: s.time, task: s.task, who: s.who, detail: s.detail, done: !!p.done?.[s.id] })),
          url: `${SITE}/cook/${p.id}`,
        };
      }
      const plans = await listDocs("cookplans");
      return {
        cook_plans: plans.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((p) => ({
          id: p.id || p._id, title: p.title, date: p.date, serve_at: p.serveAt,
          steps: (p.steps || []).length, done: Object.values(p.done || {}).filter(Boolean).length,
        })),
      };
    },
  },
];

// ─── MCP plumbing ───
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

export async function handleMessage(msg) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg?.id ?? null, -32600, "Invalid request");
  const isNotification = msg.id === undefined || msg.id === null;
  const { id, method, params = {} } = msg;

  if (method === "initialize") {
    const asked = params.protocolVersion;
    return rpcResult(id, {
      protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[1],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "mcgorrey-family-cookbook", title: "McGorrey Family Cookbook", version: "1.0.0" },
      instructions: INSTRUCTIONS,
    });
  }
  if (isNotification) return null; // notifications/initialized and friends need no reply
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") {
    return rpcResult(id, {
      tools: TOOLS.map((t) => ({
        name: t.name, description: t.description, inputSchema: t.inputSchema,
        annotations: { readOnlyHint: !!t.readOnly, destructiveHint: false, openWorldHint: false },
      })),
    });
  }
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return rpcError(id, -32602, `Unknown tool: ${params.name}`);
    try {
      const result = await tool.run(params.arguments || {});
      return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(result, null, 1) }] });
    } catch (e) {
      if (!e.expected) console.error(`Tool ${tool.name} failed:`, e);
      return rpcResult(id, { content: [{ type: "text", text: e.expected ? e.message : `Something went wrong: ${e.message}` }], isError: true });
    }
  }
  if (method === "resources/list") return rpcResult(id, { resources: [] });
  if (method === "prompts/list") return rpcResult(id, { prompts: [] });
  return rpcError(id, -32601, `Method not found: ${method}`);
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    // No server-to-client stream is offered; the spec asks for 405 in that case.
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json(rpcError(null, -32000, "This endpoint is the cookbook's connector for Claude. It only answers POST."));
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return res.status(400).json(rpcError(null, -32700, "Parse error")); }
  }
  if (!body || typeof body !== "object") return res.status(400).json(rpcError(null, -32700, "Parse error"));

  const batch = Array.isArray(body);
  const replies = [];
  for (const msg of batch ? body : [body]) {
    const reply = await handleMessage(msg);
    if (reply) replies.push(reply);
  }
  if (replies.length === 0) return res.status(202).end();
  res.setHeader("Content-Type", "application/json");
  return res.status(200).send(JSON.stringify(batch ? replies : replies[0]));
}
