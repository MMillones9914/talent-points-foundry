import { APP_IDS, TALENT_LINE_WIDTH, TEMPLATE_ROOT } from "../../constants";
import { TalentEngine } from "../../core/engine";
import { buildGrid, getTalentEdges } from "../../core/grid";
import type {
  AllocationOutcome,
  AllocationReason,
  TalentStateView,
  TalentTreeDefinition,
} from "../../core/types";
import {
  getSelectedTalentTree,
  loadProgression,
  saveProgression,
  setAvailablePoints,
  setSelectedTalentTree,
} from "../actor-store";
import { applyTalentChange } from "../effects";
import { getSetting } from "../../settings";
import { enrichHtml, localize, notify } from "../utils";
import { listTalentTrees, readTalentTree } from "../tree-repository";
import { HandlebarsApplication } from "./base-app";

interface ActorAppContext {
  hasTrees: boolean;
  treeOptions: Array<{ key: string; label: string; selected: boolean }>;
  treeName: string;
  treeDescription: string;
  groups: any[];
  points: number;
  earned: number;
  spent: number;
  canEditPoints: boolean;
  canRemovePoints: boolean;
  pointsImage: string;
}

const REASON_FALLBACK: Record<AllocationReason, string> = {
  "not-allowed": "not-allowed",
  "unknown-talent": "unknown-talent",
  "no-points": "no-points",
  "max-points": "max-points",
  requirements: "requirements",
  "minimum-group-points": "minimum-group-points",
  condition: "condition",
  "locked-out": "locked-out",
  "missing-required-talents": "missing-required-talents",
  "mutual-exclusion": "mutual-exclusion",
  "nothing-to-refund": "nothing-to-refund",
  "dependency-locked": "dependency-locked",
};

export class TalentPointsApp extends HandlebarsApplication {
  readonly actor: any;
  private definition?: TalentTreeDefinition;
  private engine?: TalentEngine;
  private operation = false;
  private resizeController?: AbortController;

  constructor(actor: any) {
    super();
    this.actor = typeof actor === "string" ? fromUuidSync(actor) : actor;
  }

  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.actor],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-points-app.title",
      icon: "fas fa-code-branch",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"],
    },
    position: {
      width: 780,
      height: 640,
    },
  };

  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.actor}.hbs`,
      scrollable: [".tp-groups"],
      classes: ["tp-scrollable"],
    },
  };

  get title(): string {
    return `${localize("talent-points.talent-points-app.title")}: ${this.actor?.name ?? ""}`;
  }

  async _prepareContext(): Promise<ActorAppContext> {
    const trees = listTalentTrees();
    const treeOptions = trees.map((journal) => ({
      key: journal.uuid,
      label: journal.name,
      selected: false,
    }));

    if (trees.length === 0) {
      return {
        hasTrees: false,
        treeOptions,
        treeName: "",
        treeDescription: "",
        groups: [],
        points: 0,
        earned: 0,
        spent: 0,
        canEditPoints: false,
        canRemovePoints: false,
        pointsImage: "",
      };
    }

    const selectedUuid = getSelectedTalentTree(this.actor);
    const selected = trees.find((journal) => journal.uuid === selectedUuid) ?? trees[0];
    const tree = readTalentTree(selected);
    const state = loadProgression(this.actor, tree);
    const engine = this.createEngine(tree, state);
    await engine.prepare();

    this.definition = tree;
    this.engine = engine;

    const progress = engine.getProgress();
    const statuses = await engine.statuses();
    const ownsActor = game.user.isGM || Boolean(this.actor?.isOwner);
    const canEditPoints = ownsActor && (game.user.isGM || !getSetting("playersCantEditPoints"));
    const canRemovePoints = ownsActor && (game.user.isGM || !getSetting("playersCantRemovePoints"));

    for (const option of treeOptions) option.selected = option.key === tree.id;

    const groups = await Promise.all(
      tree.groups.map(async (group) => {
        const layout = buildGrid(group, tree.talents);
        const cells = await Promise.all(
          layout.cells.map(async (cell) => {
            if (!cell.talent) {
              return { empty: true, row: cell.row, col: cell.col };
            }

            const status = statuses[cell.talent.id];
            const round =
              cell.talent.style === "circle" ||
              (cell.talent.style !== "square" && tree.style === "circle");

            return {
              empty: false,
              row: cell.row,
              col: cell.col,
              id: cell.talent.id,
              name: cell.talent.name,
              image: cell.talent.image || "icons/svg/aura.svg",
              tooltip: await this.buildTooltip(tree, status),
              unlocked: status.unlocked,
              available: status.available,
              excluded: status.excluded,
              round,
              color: cell.talent.color || "",
              spent: status.spent,
              maxPoints: status.maxPoints,
              showPoints: status.maxPoints > 1,
              cssClass: [
                round ? "round" : "",
                status.unlocked ? "is-unlocked" : "",
                status.available ? "can-be-unlocked" : "",
                status.excluded ? "excluded" : "",
              ]
                .filter(Boolean)
                .join(" "),
            };
          }),
        );

        return {
          ...group,
          gridTemplate: layout.gridTemplate,
          spent: progress.groupSpent[group.id] ?? 0,
          showSpent: Boolean(tree.showPointsInGroup) && tree.groups.length > 1,
          cells,
        };
      }),
    );

    return {
      hasTrees: true,
      treeOptions,
      treeName: tree.name,
      treeDescription: tree.description ?? "",
      groups,
      points: progress.points,
      earned: progress.earned,
      spent: progress.spent,
      canEditPoints,
      canRemovePoints,
      pointsImage: tree.pointsImage ?? "",
    };
  }

  _onRender(): void {
    super._onRender();

    const treeSelect = this.element.querySelector(
      "select[name='selectedTree']",
    ) as HTMLSelectElement | null;
    treeSelect?.addEventListener("change", async () => {
      await setSelectedTalentTree(this.actor, treeSelect.value);
      await this.render(true);
    });

    const pointsInput = this.element.querySelector(
      "input[name='points']",
    ) as HTMLInputElement | null;
    pointsInput?.addEventListener("change", async () => {
      if (!this.definition) return;
      if (!this.canControlActor() || (game.user.isGM === false && getSetting("playersCantEditPoints"))) {
        notify("warn", localize("talent-points.notifications.points-locked"));
        await this.render(true);
        return;
      }

      await setAvailablePoints(this.actor, this.definition, Number(pointsInput.value));
      await this.render(true);
    });

    const talentNodes = Array.from(
      this.element.querySelectorAll(".tp-node[data-talent-id]"),
    ) as HTMLElement[];

    for (const node of talentNodes) {
      const talentId = node.getAttribute("data-talent-id");
      if (!talentId) continue;

      node.addEventListener("click", (event) => {
        event.preventDefault();
        void this.allocate(talentId);
      });

      node.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        void this.refund(talentId);
      });
    }

    this.drawLinks();

    this.resizeController?.abort();
    this.resizeController = new AbortController();
    window.addEventListener("resize", () => this.drawLinks(), {
      signal: this.resizeController.signal,
    });
  }

  _onClose(): void {
    this.resizeController?.abort();
    super._onClose();
  }

  private createEngine(tree: TalentTreeDefinition, state: { points: number; talents: Record<string, number> }): TalentEngine {
    return new TalentEngine({
      tree,
      state,
      actor: this.actor,
      onScriptError: (error, script) => {
        console.error("[talent-points] Script error", error, script);
        notify("error", localize("talent-points.errors.script"));
      },
    });
  }

  private canControlActor(): boolean {
    return game.user.isGM || Boolean(this.actor?.isOwner);
  }

  private async allocate(talentId: string): Promise<void> {
    if (this.operation || !this.definition) return;
    if (!this.canControlActor()) {
      notify("warn", localize("talent-points.reasons.not-allowed"));
      return;
    }

    this.operation = true;

    try {
      const state = loadProgression(this.actor, this.definition);
      const engine = this.createEngine(this.definition, state);
      await engine.prepare();
      const result = await engine.tryAllocate(talentId);

      if (!result.allowed) {
        notify("warn", this.reasonMessage(result));
        return;
      }

      const talent = engine.getTalent(talentId);
      await saveProgression(this.actor, this.definition, result.state);
      await applyTalentChange({
        actor: this.actor,
        tree: this.definition,
        talent,
        spent: result.spent,
        becameUnlocked: result.becameUnlocked,
        engine,
        state: result.state,
      });

      await this.render(true);
    } catch (error) {
      console.error("[talent-points] Allocation failed", error);
      notify("error", localize("talent-points.errors.allocation"));
    } finally {
      this.operation = false;
    }
  }

  private async refund(talentId: string): Promise<void> {
    if (this.operation || !this.definition) return;
    if (!this.canControlActor()) {
      notify("warn", localize("talent-points.reasons.not-allowed"));
      return;
    }
    if (!(game.user.isGM || !getSetting("playersCantRemovePoints"))) {
      notify("warn", localize("talent-points.notifications.refund-locked"));
      return;
    }

    this.operation = true;
    try {
      const state = loadProgression(this.actor, this.definition);
      const engine = this.createEngine(this.definition, state);
      const result = engine.tryRefund(talentId);

      if (!result.allowed) {
        notify("warn", this.reasonMessage(result));
        return;
      }

      const talent = engine.getTalent(talentId);
      await saveProgression(this.actor, this.definition, result.state);
      await applyTalentChange({
        actor: this.actor,
        tree: this.definition,
        talent,
        spent: result.spent,
        becameUnlocked: false,
        playUnlockSound: false,
        engine,
        state: result.state,
      });

      await this.render(true);
    } catch (error) {
      console.error("[talent-points] Refund failed", error);
      notify("error", localize("talent-points.errors.refund"));
    } finally {
      this.operation = false;
    }
  }

  private reasonMessage(result: AllocationOutcome): string {
    return result.reasons
      .map((reason) => localize(`talent-points.reasons.${REASON_FALLBACK[reason] ?? "not-allowed"}`))
      .join(" ");
  }

  private async buildTooltip(tree: TalentTreeDefinition, status: TalentStateView): Promise<string> {
    const talent = status.talent;
    const requirementResults = status.allocation.requirementResults;

    const requirements = requirementResults
      .map((result) => {
        const label = result.requirement.label || result.requirement.attribute || "";
        return `<span class="tp-requirement ${result.met ? "valid" : "invalid"}">${escapeHtml(label)} ${escapeHtml(
          String(result.requirement.value ?? ""),
        )}</span>`;
      })
      .join("");

    const requiredNames = (talent.requiredTalents ?? [])
      .map((id) => tree.talents.find((candidate) => candidate.id === id)?.name)
      .filter((name): name is string => Boolean(name))
      .map((name) => `<span class="tp-requirement">${escapeHtml(name)}</span>`)
      .join("");

    const mutualExclusion =
      (talent.mutualExclusion ?? 0) > 0
        ? `<p class="tp-mutual-exclusion">${escapeHtml(
            localize("talent-points.talent-points-app.mutual-exclusion", {
              count: talent.mutualExclusion,
            }),
          )}</p>`
        : "";

    const statusLine = status.unlocked
      ? `<p class="tp-tooltip-status">${escapeHtml(localize("talent-points.talent-points-app.unlocked"))}</p>`
      : status.available
        ? `<p class="tp-tooltip-status available">${escapeHtml(localize("talent-points.talent-points-app.available"))}</p>`
        : "";

    const tier = status.tier !== null && status.tier > 0
      ? `<p class="tp-tooltip-tier">${escapeHtml(
          localize("talent-points.talent-points-app.tier", { tier: status.tier }),
        )}</p>`
      : "";

    const html = `<figure>
      <img src="${escapeHtml(talent.image || "icons/svg/aura.svg")}" alt="${escapeHtml(talent.name)}" />
      <h1>${escapeHtml(talent.name)}</h1>
    </figure>
    ${statusLine}
    <p class="tp-tooltip-cost">${escapeHtml(
      localize("talent-points.talent-points-app.cost", { points: status.maxPoints }),
    )}</p>
    ${tier}
    ${requirements || requiredNames ? `<div class="tp-tooltip-requirements"><strong>${escapeHtml(
      localize("talent-points.talent-points-app.prerequisites"),
    )}</strong>${requirements}${requiredNames}</div>` : ""}
    ${mutualExclusion}
    ${await enrichHtml(talent.description ?? "")}`;

    return html;
  }

  private drawLinks(): void {
    if (!this.definition) return;
    const edges = getTalentEdges(this.definition.talents);

    for (const group of this.definition.groups) {
      const groupElement = this.element.querySelector(
        `.tp-group[data-group-id="${group.id}"]`,
      ) as HTMLElement | null;
      if (!groupElement) continue;

      // Resize/redraw can happen without a full render: remove old lines first.
      for (const previous of Array.from(groupElement.querySelectorAll("svg.tp-links"))) {
        previous.remove();
      }

      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const bounds = groupElement.getBoundingClientRect();
      const origin = { x: bounds.x + 4, y: bounds.y + 4 };
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("viewBox", `0 0 ${Math.max(1, bounds.width - 8)} ${Math.max(1, bounds.height - 8)}`);
      svg.classList.add("tp-links");

      for (const edge of edges) {
        const source = this.definition.talents.find((talent) => talent.id === edge.from);
        const target = this.definition.talents.find((talent) => talent.id === edge.to);
        if (!source || !target || source.groupId !== group.id || target.groupId !== group.id) continue;

        const sourceElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.from}"]`,
        ) as HTMLElement | null;
        const targetElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.to}"]`,
        ) as HTMLElement | null;
        if (!sourceElement || !targetElement) continue;

        const sourceRect = sourceElement.getBoundingClientRect();
        const targetRect = targetElement.getBoundingClientRect();
        const x1 = sourceRect.x + sourceRect.width / 2 - origin.x;
        const y1 = sourceRect.y + sourceRect.height / 2 - origin.y;
        const x2 = targetRect.x + targetRect.width / 2 - origin.x;
        const y2 = targetRect.y + targetRect.height / 2 - origin.y;

        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        line.setAttribute("stroke", group.color);
        line.setAttribute("stroke-width", String(TALENT_LINE_WIDTH));

        if (this.engine && !(this.engine.isUnlocked(edge.from) && this.engine.isUnlocked(edge.to))) {
          line.classList.add("inactive");
        }

        svg.appendChild(line);
      }

      groupElement.appendChild(svg);
    }
  }
}

function escapeHtml(value: string): string {
  return foundry.utils.escapeHTML?.(value) ?? value;
}

export function openTalentPointsApp(actor: any): TalentPointsApp {
  const app = new TalentPointsApp(actor);
  app.render(true);
  return app;
}

export function selectedTreeFor(actor: any): string | undefined {
  const trees = listTalentTrees();
  const selected = getSelectedTalentTree(actor);
  if (selected && trees.some((journal) => journal.uuid === selected)) return selected;
  return trees[0]?.uuid;
}
