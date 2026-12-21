/**
 * Award talent points when an actor levels up.
 *
 * Usage:
 *   1. Create a script macro and paste this file.
 *   2. Set `TREE_UUID` to your talent tree journal UUID (optional).
 *   3. Run it after a rest, a level-up, or from a system hook.
 *
 * The macro stores the last awarded level in the `talent-points` flag scope so
 * it is safe to run repeatedly.
 */

const TREE_UUID = ""; // e.g. "JournalEntry.abc123"; empty = actor's selected/first tree
const POINTS_PER_LEVEL = 1;

const api = game.talentPoints;
if (!api) {
  ui.notifications.error("Talent Points is not ready.");
  return;
}

const actor = canvas.tokens?.controlled[0]?.actor ?? game.user.character;
if (!actor) {
  ui.notifications.warn("Select a token or assign a character first.");
  return;
}

const level = Number(actor.system?.attributes?.level?.value ?? 0);
const lastLevel = Number(actor.getFlag("talent-points", "lastAwardedLevel") ?? 0);

if (level <= lastLevel) {
  ui.notifications.info(`${actor.name} has no new levels to award.`);
  return;
}

const gained = (level - lastLevel) * POINTS_PER_LEVEL;
const treeUuid = TREE_UUID || undefined;

await api.grantPoints(actor, gained, treeUuid);
await actor.setFlag("talent-points", "lastAwardedLevel", level);

ui.notifications.info(`${actor.name} gained ${gained} talent point(s).`);
