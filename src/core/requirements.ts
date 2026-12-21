import type {
  AttributeResolver,
  ComparisonOperator,
  RequirementResult,
  TalentRequirement,
} from "./types";

const OPERATOR_ALIASES: Record<string, ComparisonOperator> = {
  "=": "equals",
  "==": "equals",
  equals: "equals",
  "!=": "not-equals",
  "<>": "not-equals",
  "not-equals": "not-equals",
  ">": "greater-than",
  "greater-than": "greater-than",
  "<": "less-than",
  "less-than": "less-than",
  ">=": "greater-or-equals",
  "=>": "greater-or-equals",
  "greater-or-equals": "greater-or-equals",
  "<=": "less-or-equals",
  "=<": "less-or-equals",
  "less-or-equals": "less-or-equals",
};

const OPERATOR_LABELS: Record<ComparisonOperator, string> = {
  equals: "=",
  "not-equals": "!=",
  "greater-than": ">",
  "less-than": "<",
  "greater-or-equals": ">=",
  "less-or-equals": "<=",
};

export const OPERATORS = Object.keys(OPERATOR_LABELS) as ComparisonOperator[];

/** Reads a dot separated path without depending on Foundry. */
export function getPathValue(source: unknown, path: string): unknown {
  if (source == null || !path) return undefined;

  let current: unknown = source;
  for (const part of path.split(".")) {
    if (current == null) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Default attribute resolver.
 *
 * Supports both absolute paths (`system.attributes.level.value`) and the
 * convenient `@attributes.level.value` syntax used by the original module.
 */
export const defaultAttributeResolver: AttributeResolver = (actor, attribute) => {
  if (!actor || !attribute) return undefined;

  const candidates: string[] = [];
  if (attribute.startsWith("@")) {
    const clean = attribute.slice(1);
    candidates.push(clean.startsWith("system.") ? clean : `system.${clean}`, clean);
  } else {
    candidates.push(attribute);
    if (!attribute.startsWith("system.")) candidates.push(`system.${attribute}`);
  }

  for (const candidate of candidates) {
    const value = getPathValue(actor, candidate);
    if (value !== undefined) return value;
  }

  return undefined;
};

function coerce(value: unknown): string | number | boolean {
  if (typeof value !== "string") {
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (value === null || value === undefined) return "";
    return String(value);
  }

  const trimmed = value.trim();
  if (trimmed === "") return value;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) return numeric;

  return value;
}

export function compareValues(
  actual: unknown,
  operator: ComparisonOperator,
  expected: unknown,
): boolean {
  const left = coerce(actual);
  const right = coerce(expected);

  switch (operator) {
    case "equals":
      return left == right;
    case "not-equals":
      return left != right;
    case "greater-than":
      return (left as number) > (right as number);
    case "less-than":
      return (left as number) < (right as number);
    case "greater-or-equals":
      return (left as number) >= (right as number);
    case "less-or-equals":
      return (left as number) <= (right as number);
    default:
      return false;
  }
}

export function checkRequirement(
  requirement: TalentRequirement,
  actor: unknown,
  resolver: AttributeResolver = defaultAttributeResolver,
): RequirementResult {
  if (!requirement.attribute) {
    return { requirement, met: true, actual: undefined };
  }

  const actual = resolver(actor, requirement.attribute);
  return {
    requirement,
    actual,
    met: actual !== undefined && compareValues(actual, requirement.operator, requirement.value),
  };
}

export function checkRequirements(
  requirements: TalentRequirement[] | undefined,
  actor: unknown,
  resolver: AttributeResolver = defaultAttributeResolver,
): RequirementResult[] {
  return (requirements ?? []).map((requirement) => checkRequirement(requirement, actor, resolver));
}

/** Parses a user friendly list of requirements, one per line. */
export function parseRequirementsText(text: string): TalentRequirement[] {
  const requirements: TalentRequirement[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const parts = line.split("|").map((part) => part.trim());
    const [label = "", attribute = "", rawOperator = "=", ...valueParts] = parts;
    const valueText = valueParts.join(" | ");

    requirements.push({
      label: label || attribute || "Requirement",
      attribute: attribute || undefined,
      operator: normalizeOperator(rawOperator),
      value: coerce(valueText),
    });
  }

  return requirements;
}

export function formatRequirementsText(requirements: TalentRequirement[] | undefined): string {
  return (requirements ?? [])
    .map((requirement) => {
      const operator = OPERATOR_LABELS[requirement.operator] ?? "=";
      return [requirement.label, requirement.attribute ?? "", operator, String(requirement.value ?? "")]
        .join(" | ");
    })
    .join("\n");
}

export function normalizeOperator(value: unknown): ComparisonOperator {
  const key = String(value ?? "=").trim().toLowerCase();
  return OPERATOR_ALIASES[key] ?? "equals";
}

export function normalizeRequirement(value: unknown): TalentRequirement | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;

  return {
    label: String(raw.label ?? raw.attribute ?? "Requirement"),
    attribute: raw.attribute ? String(raw.attribute) : undefined,
    operator: normalizeOperator(raw.operator),
    value: coerce(raw.value ?? ""),
  };
}
