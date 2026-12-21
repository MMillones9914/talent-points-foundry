import type { ScriptErrorHandler } from "./types";

type AsyncFunctionConstructor = new (
  ...args: string[]
) => (...values: unknown[]) => Promise<unknown>;

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as AsyncFunctionConstructor;

export interface ScriptExecutionOptions {
  onError?: ScriptErrorHandler;
}

export interface ScriptContext {
  [key: string]: unknown;
  actor?: unknown;
  talent?: unknown;
  group?: unknown;
  tree?: unknown;
  state?: unknown;
  engine?: unknown;
  /** Compatibility aliases from the original module. */
  skill?: unknown;
  skillTree?: unknown;
  skillHelper?: unknown;
}

/**
 * Runs a user script with the same arguments exposed by the original module:
 * `actor`, `talent`, `group`, `tree`, plus `state` and `engine`.
 *
 * Scripts are intentionally powerful. Only GMs should be able to edit them.
 */
export async function runScript(
  script: string,
  context: ScriptContext = {},
  options: ScriptExecutionOptions = {},
): Promise<unknown> {
  if (!script || !script.trim()) return undefined;

  const names = [
    "actor",
    "talent",
    "group",
    "tree",
    "engine",
    "state",
    // Compatibility aliases from the original module.
    "skill",
    "skillTree",
    "skillHelper",
  ];
  const values = [
    context.actor,
    context.talent,
    context.group,
    context.tree,
    context.engine,
    context.state,
    context.skill ?? context.talent,
    context.skillTree ?? context.tree,
    context.skillHelper ?? context.engine,
  ];

  try {
    const fn = new AsyncFunction(...names, script);
    return await fn(...values);
  } catch (error) {
    console.error("[talent-points] Script error", error, { script, context });
    options.onError?.(error, script, context);
    return undefined;
  }
}

/** Evaluates a condition script. Empty conditions are always true. */
export async function runConditionScript(
  script: string | undefined,
  context: ScriptContext = {},
  options: ScriptExecutionOptions = {},
): Promise<boolean> {
  if (!script || !script.trim()) return true;

  // Compatibility with the original `@attribute` shorthand.
  const normalized = script.replace(/@(?=[A-Za-z_$])/g, "actor.system.");
  const body = /\breturn\b/.test(normalized) ? normalized : `return (${normalized});`;
  const result = await runScript(body, context, options);
  return Boolean(result);
}
