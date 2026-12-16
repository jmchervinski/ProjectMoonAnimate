/**
 * Project Moon TTRPG - Automated Animations
 *
 * Bridges the Project Moon TTRPG system's attack flow to the Automated
 * Animations module (id "autoanimations"). When a weapon attack is rolled
 * from a sheet, the real weapon Item is handed to
 * `AutomatedAnimations.playAnimation`, so any animation configured in
 * Automated Animations (Automatic Recognition by item name, or the item's own
 * A-A config) plays from the attacker's token to the chosen target.
 *
 * Sequencer broadcasts the animation to every client, so each attack is
 * handled on one client only: the one that runs the system's attack code.
 */

const MODULE_ID = "pmttrpg-automated-animations";
const SYSTEM_ID = "projectmoonttrpg";

/** When the animation plays. */
const TRIGGERS = {
  DECLARE: "declare", // the moment the attacker rolls the attack
  CLASH: "clash",     // when the clash is resolved (dice compared)
  HIT: "hit",         // only when the attack connects after the clash
};

/** Message ids already animated, so one roll never plays twice. */
const played = new Set();

const setting = (key) => game.settings.get(MODULE_ID, key);

function log(...args) {
  if (setting("debug")) console.log(`${MODULE_ID} |`, ...args);
}

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "enabled", {
    name: "PMAA.Settings.Enabled.Name",
    hint: "PMAA.Settings.Enabled.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "trigger", {
    name: "PMAA.Settings.Trigger.Name",
    hint: "PMAA.Settings.Trigger.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      [TRIGGERS.DECLARE]: "PMAA.Settings.Trigger.Declare",
      [TRIGGERS.CLASH]: "PMAA.Settings.Trigger.Clash",
      [TRIGGERS.HIT]: "PMAA.Settings.Trigger.Hit",
    },
    default: TRIGGERS.DECLARE,
  });

  game.settings.register(MODULE_ID, "noTarget", {
    name: "PMAA.Settings.NoTarget.Name",
    hint: "PMAA.Settings.NoTarget.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "useUserTargets", {
    name: "PMAA.Settings.UseUserTargets.Name",
    hint: "PMAA.Settings.UseUserTargets.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "debug", {
    name: "PMAA.Settings.Debug.Name",
    hint: "PMAA.Settings.Debug.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });
});

/* -------------------------------------------- */
/*  Token helpers                               */
/* -------------------------------------------- */

/** A Token placeable on the current scene for a token id, document or placeable. */
function tokenFrom(ref) {
  if (!ref || !canvas?.ready) return null;
  if (typeof ref === "string") return canvas.tokens.get(ref) ?? null;
  if (ref.object) return ref.object;              // TokenDocument
  if (ref.document && ref.center) return ref;    // Token placeable
  return null;
}

/** The token that represents an actor on the current scene. */
function tokenForActor(actor, preferredTokenId = null) {
  if (!actor || !canvas?.ready) return null;
  const preferred = tokenFrom(preferredTokenId);
  if (preferred) return preferred;
  if (actor.isToken) {
    const own = tokenFrom(actor.token);
    if (own) return own;
  }
  const controlled = canvas.tokens.controlled.find((t) => t.actor?.id === actor.id);
  if (controlled) return controlled;
  return actor.getActiveTokens?.(true, false)?.[0] ?? null;
}

/** Targets picked with Foundry's own targeting tool, if the setting allows it. */
function userTargets(source) {
  if (!setting("useUserTargets")) return [];
  return Array.from(game.user.targets ?? []).filter((t) => t !== source);
}

/* -------------------------------------------- */
/*  Playing                                     */
/* -------------------------------------------- */

function automatedAnimations() {
  const api = globalThis.AutomatedAnimations;
  if (api?.playAnimation) return api;
  return null;
}

/**
 * Hand one attack to Automated Animations.
 * @param {object} args
 * @param {Token} args.source       attacker token placeable
 * @param {Item}  args.item         the weapon (or skill/tool) used
 * @param {Token[]} [args.targets]  target token placeables
 * @param {boolean} [args.hit]      whether the attack connected; undefined = unknown
 * @param {string} [args.key]       de-duplication key
 */
async function play({ source, item, targets = [], hit, key }) {
  if (!setting("enabled")) return;
  if (!source || !item) {
    log("skipped: no source token or no item", { source, item });
    return;
  }
  if (key) {
    if (played.has(key)) return;
    played.add(key);
    setTimeout(() => played.delete(key), 30_000);
  }

  const api = automatedAnimations();
  if (!api) {
    ui.notifications?.error(game.i18n.localize("PMAA.Notify.NoAA"));
    return;
  }

  targets = targets.filter(Boolean);
  if (!targets.length) targets = userTargets(source);

  const options = { targets };
  if (hit !== undefined) options.hitTargets = hit ? targets : [];

  log(`playing '${item.name}'`, { source: source.name, targets: targets.map((t) => t.name), hit });
  try {
    await api.playAnimation(source, item, options);
  } catch (err) {
    console.error(`${MODULE_ID} | Automated Animations failed for '${item.name}'`, err);
  }
}

/* -------------------------------------------- */
/*  System hooks                                */
/* -------------------------------------------- */

/**
 * `projectmoonttrpg.onAttackRoll` fires twice per targeted attack:
 *  1. when the attacker rolls (payload has `templateData`), on the attacker's client;
 *  2. when the clash is resolved (payload has `clash`), on the resolving client.
 */
function onAttackRoll(context) {
  const payload = context?.payload ?? {};
  const phase = payload.clash ? TRIGGERS.CLASH : TRIGGERS.DECLARE;
  if (setting("trigger") !== phase) return;

  const actor = payload.actor ?? context.actor ?? null;
  const item = payload.item ?? (payload.itemId ? actor?.items.get(payload.itemId) : null);
  const source = tokenForActor(actor, payload.tokenId);
  const target = tokenFrom(payload.targetTokenId)
    ?? tokenFrom(payload.targetToken)
    ?? tokenForActor(payload.targetActor ?? game.actors.get(payload.targetActorId));

  play({ source, item, targets: [target] });
}

/** `pmttrpg.attackConnected`: fires after a clash only when an attack lands. */
function onAttackConnected(payload) {
  if (setting("trigger") !== TRIGGERS.HIT) return;
  const source = tokenForActor(payload?.attacker);
  const target = tokenForActor(payload?.defender);
  play({ source, item: payload?.item, targets: [target], hit: true });
}

/**
 * A weapon rolled with no target posts a plain move card and never reaches
 * the clash code, so catch it from the chat message instead.
 */
function onCreateChatMessage(message, _options, userId) {
  if (userId !== game.user.id) return;
  if (!setting("noTarget")) return;
  if (message.flags?.[SYSTEM_ID]?.rollType !== "damage") return;

  const card = new DOMParser().parseFromString(message.content ?? "", "text/html").querySelector(".move-card");
  if (!card || card.dataset.targetActorId) return; // targeted attacks are handled by the clash hooks

  const actor = game.actors.get(card.dataset.actorId ?? message.speaker?.actor)
    ?? ChatMessage.getSpeakerActor?.(message.speaker);
  if (!actor) return;

  // The card title is "Weapon" or "Weapon · Ammo/Tool/Skill".
  const title = card.querySelector(".cell__title")?.textContent?.trim() ?? "";
  const weaponName = title.split(" · ")[0].trim();
  const weapons = actor.items.filter((i) => i.type === "weapon");
  const item = weapons.find((i) => i.name === weaponName)
    ?? weapons.find((i) => title.includes(i.name));
  if (!item) {
    log("no-target roll: no weapon matched card title", title);
    return;
  }

  const source = tokenForActor(actor, message.speaker?.token ?? card.dataset.tokenId);
  play({ source, item, key: message.id });
}

Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM_ID) {
    console.warn(`${MODULE_ID} | inactive: the world's system is '${game.system.id}', not '${SYSTEM_ID}'.`);
    return;
  }
  if (!automatedAnimations()) {
    ui.notifications?.warn(game.i18n.localize("PMAA.Notify.NoAA"));
  }
  if (game.modules.get("automated-animations-for-all")?.active && game.user.isGM) {
    ui.notifications?.info(game.i18n.localize("PMAA.Notify.AAFAActive"));
  }

  Hooks.on("projectmoonttrpg.onAttackRoll", onAttackRoll);
  Hooks.on("pmttrpg.attackConnected", onAttackConnected);
  Hooks.on("createChatMessage", onCreateChatMessage);

  // Small API for macros: game.modules.get(id).api.play(token, item, targets)
  game.modules.get(MODULE_ID).api = {
    play: (source, item, targets = []) => play({
      source: tokenFrom(source) ?? tokenForActor(source),
      item,
      targets: targets.map((t) => tokenFrom(t) ?? tokenForActor(t)),
    }),
  };
  log("ready");
});
