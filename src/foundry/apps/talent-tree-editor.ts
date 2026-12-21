import { APP_IDS, TALENT_LINE_WIDTH, TEMPLATE_ROOT } from "../../constants";
import { buildGrid, getTalentEdges } from "../../core/grid";
import type {
  LinkedTalentRule,
  TalentDraft,
  TalentRequirement,
  TalentStyle,
} from "../../core/types";
import { JournalTalentTreeRepository } from "../tree-repository";
import {
  asNumber,
  asString,
  confirmDialog,
  localize,
  notify,
} from "../utils";
import { HandlebarsApplication } from "./base-app";
import { FormDialogApp } from "./form-dialog";

function talentRuleValue(rule: LinkedTalentRule | undefined): string {
  if (rule === "some" || rule === "all") return rule;
  if (typeof rule === "number" && rule > 0) return String(rule);
  return "";
}

function parseTalentRule(value: unknown): LinkedTalentRule {
  const text = asString(value).trim().toLowerCase();
  if (text === "some" || text === "all") return text;
  const numeric = Number(text);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}

function normalizeTalentStyle(value: unknown): TalentStyle {
  return value === "square" || value === "circle" ? value : "default";
}

export class TalentTreeEditor extends HandlebarsApplication {
  readonly journal: any;
  private repository: JournalTalentTreeRepository;
  private resizeController?: AbortController;

  constructor(journal: any) {
    super();
    this.journal = journal;
    this.repository = new JournalTalentTreeRepository(journal);
  }

  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.editor],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-tree-editor.title",
      icon: "fas fa-code-branch",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"],
    },
    position: {
      width: 900,
      height: 700,
    },
  };

  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.editor}.hbs`,
      scrollable: [".tp-groups"],
      classes: ["tp-scrollable"],
    },
  };

  get title(): string {
    return `${localize("talent-points.talent-tree-editor.title")}: ${this.journal?.name ?? ""}`;
  }

  async _prepareContext(): Promise<Record<string, unknown>> {
    const tree = this.repository.refresh();
    const groups = tree.groups.map((group) => {
      const layout = buildGrid(group, tree.talents);
      return {
        ...group,
        gridTemplate: layout.gridTemplate,
        cells: layout.cells.map((cell) => {
          if (!cell.talent) return { empty: true, row: cell.row, col: cell.col };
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
            points: cell.talent.maxPoints > 1 ? cell.talent.maxPoints : 0,
            round,
            color: cell.talent.color || "",
            cssClass: [
              round ? "round" : "",
              cell.talent.maxPoints > 1 ? "tiered" : "",
            ]
              .filter(Boolean)
              .join(" "),
          };
        }),
      };
    });

    return {
      tree,
      groups,
      hasGroups: tree.groups.length > 0,
    };
  }

  _onRender(): void {
    super._onRender();

    (this.element.querySelector("[data-tp-action='add-group']") as HTMLElement | null)?.addEventListener(
      "click",
      (event: Event) => {
        event.preventDefault();
        void this.addGroup();
      },
    );

    (this.element.querySelector("[data-tp-action='configure-tree']") as HTMLElement | null)?.addEventListener(
      "click",
      (event: Event) => {
        event.preventDefault();
        void this.openTreeDialog();
      },
    );

    (this.element.querySelector("[data-tp-action='close']") as HTMLElement | null)?.addEventListener(
      "click",
      (event: Event) => {
        event.preventDefault();
        void this.close();
      },
    );

    const groupButtons = Array.from(
      this.element.querySelectorAll(
        "[data-tp-action='edit-group'], [data-tp-action='delete-group'], [data-tp-action='move-group-left'], [data-tp-action='move-group-right']",
      ),
    ) as HTMLElement[];

    for (const button of groupButtons) {
      button.addEventListener("click", (event: Event) => {
        event.preventDefault();
        const groupId = (event.currentTarget as HTMLElement).dataset.groupId;
        if (!groupId) return;

        switch (button.dataset.tpAction) {
          case "edit-group":
            void this.openGroupDialog(groupId);
            break;
          case "delete-group":
            void this.deleteGroup(groupId);
            break;
          case "move-group-left":
            void this.moveGroup(groupId, -1);
            break;
          case "move-group-right":
            void this.moveGroup(groupId, 1);
            break;
        }
      });
    }

    for (const node of Array.from(this.element.querySelectorAll(".tp-node"))) {
      const element = node as HTMLElement;
      const talentId = element.dataset.talentId;
      const row = asNumber(element.dataset.row, 0);
      const col = asNumber(element.dataset.col, 0);
      const groupId = (element.closest(".tp-group") as HTMLElement | null)?.dataset.groupId;

      element.addEventListener("click", (event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        event.preventDefault();
        if (talentId) void this.openTalentDialog(talentId);
        else if (groupId) void this.createTalent(groupId, row, col);
      });

      if (talentId) {
        element.setAttribute("draggable", "true");
        element.addEventListener("dragstart", (event) => {
          event.dataTransfer?.setData(
            "text/plain",
            JSON.stringify({ kind: "talent", id: talentId }),
          );
          if (event.dataTransfer) event.dataTransfer.effectAllowed = "link";
        });

        element.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          void this.deleteTalent(talentId);
        });
      }

      element.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "link";
      });

      element.addEventListener("drop", (event) => {
        event.preventDefault();
        void this.handleDrop(event, groupId, row, col, talentId);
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

  private async addGroup(): Promise<void> {
    const group = await this.repository.addGroup();
    await this.openGroupDialog(group.id);
    await this.render(true);
  }

  private async moveGroup(groupId: string, direction: -1 | 1): Promise<void> {
    await this.repository.moveGroup(groupId, direction);
    await this.render(true);
  }

  private async deleteGroup(groupId: string): Promise<void> {
    const group = this.repository.getGroup(groupId);
    if (!group) return;

    const confirmed = await confirmDialog(
      localize("talent-points.talent-tree-editor.delete-group-title"),
      localize("talent-points.talent-tree-editor.delete-group-content", { name: group.name }),
    );
    if (!confirmed) return;

    await this.repository.removeGroup(groupId, true);
    await this.render(true);
  }

  private async createTalent(groupId: string, row: number, col: number): Promise<void> {
    const talentId = await this.repository.createTalent({ groupId, row, col });
    await this.openTalentDialog(talentId);
    await this.render(true);
  }

  private async deleteTalent(talentId: string): Promise<void> {
    const talent = this.repository.getTalent(talentId);
    if (!talent) return;

    const confirmed = await confirmDialog(
      localize("talent-points.talent-tree-editor.delete-talent-title"),
      localize("talent-points.talent-tree-editor.delete-talent-content", { name: talent.name }),
    );
    if (!confirmed) return;

    await this.repository.deleteTalent(talentId);
    await this.render(true);
  }

  private async handleDrop(
    event: DragEvent,
    groupId: string | undefined,
    row: number,
    col: number,
    targetTalentId: string | undefined,
  ): Promise<void> {
    if (!groupId) return;
    const raw = event.dataTransfer?.getData("text/plain");
    if (!raw) return;

    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }

    if (data.kind === "talent" && data.id) {
      if (targetTalentId && targetTalentId !== data.id) {
        await this.repository.toggleLink(String(data.id), targetTalentId);
      } else if (!targetTalentId) {
        await this.repository.moveTalent(String(data.id), { groupId, row, col });
      }

      await this.render(true);
      return;
    }

    if (data.type === "JournalEntryPage" && data.uuid) {
      const page = await fromUuid(String(data.uuid));
      if (!page || page.parent?.uuid !== this.journal.uuid) {
        notify("warn", localize("talent-points.talent-tree-editor.drop-error"));
        return;
      }

      if (targetTalentId && targetTalentId !== page.uuid) {
        await this.repository.toggleLink(page.uuid, targetTalentId);
      } else if (!targetTalentId) {
        await this.repository.moveTalent(page.uuid, { groupId, row, col });
      }

      await this.render(true);
      return;
    }

    if (data.type === "Item" && data.uuid) {
      if (targetTalentId) {
        notify("warn", localize("talent-points.talent-tree-editor.drop-item-on-talent"));
        return;
      }

      const item = await fromUuid(data.uuid);
      if (!item) return;

      // Like the original module, a dropped item becomes a talent linked to
      // the closest existing talents, so the new node is not orphaned.
      const closest = this.findClosestTalents(groupId, row, col);
      const talentId = await this.repository.createTalentFromItem(
        item,
        { groupId, row, col },
        { requiredTalents: closest.map((talent) => talent.id) },
      );
      await this.openTalentDialog(talentId);
      await this.render(true);
      return;
    }

    notify("warn", localize("talent-points.talent-tree-editor.drop-error"));
  }

  private findClosestTalents(
    groupId: string,
    row: number,
    col: number,
  ): Array<{ id: string }> {
    const sameGroup = this.repository.talents.filter((talent) => talent.groupId === groupId);
    const adjacent: Array<{ id: string }> = [];
    const diagonal: Array<{ id: string }> = [];

    for (const talent of sameGroup) {
      const rowDistance = Math.abs(talent.row - row);
      const colDistance = Math.abs(talent.col - col);

      if ((rowDistance === 0 && colDistance === 1) || (colDistance === 0 && rowDistance === 1)) {
        adjacent.push(talent);
      } else if (rowDistance === 1 && colDistance === 1) {
        diagonal.push(talent);
      }
    }

    if (adjacent.length > 0) return adjacent.slice(0, 1);
    return diagonal;
  }

  private async openTreeDialog(): Promise<void> {
    this.repository.refresh();
    const tree = this.repository.definition;

    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.configure-tree-title"),
      sections: [
        {
          legend: localize("talent-points.talent-tree-editor.section-identity"),
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.tree-name"),
              type: "text",
              value: tree.name,
            },
            {
              name: "description",
              label: localize("talent-points.talent-tree-editor.tree-description"),
              type: "textarea",
              value: tree.description ?? "",
            },
            {
              name: "pointsImage",
              label: localize("talent-points.talent-tree-editor.points-image"),
              hint: localize("talent-points.talent-tree-editor.points-image-hint"),
              type: "file",
              value: tree.pointsImage ?? "",
            },
          ],
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-rules"),
          fields: [
            {
              name: "linkedTalentRule",
              label: localize("talent-points.talent-tree-editor.linked-rule"),
              hint: localize("talent-points.talent-tree-editor.linked-rule-hint"),
              type: "select",
              value: tree.linkedTalentRule ?? "some",
              options: [
                { value: "some", label: localize("talent-points.talent-tree-editor.rule-some") },
                { value: "all", label: localize("talent-points.talent-tree-editor.rule-all") },
              ],
            },
            {
              name: "multipleItemsRule",
              label: localize("talent-points.talent-tree-editor.items-rule"),
              hint: localize("talent-points.talent-tree-editor.items-rule-hint"),
              type: "select",
              value: tree.multipleItemsRule ?? "all",
              options: [
                { value: "all", label: localize("talent-points.talent-tree-editor.rule-all") },
                { value: "one", label: localize("talent-points.talent-tree-editor.rule-one") },
              ],
            },
            {
              name: "style",
              label: localize("talent-points.talent-tree-editor.style"),
              hint: localize("talent-points.talent-tree-editor.style-hint"),
              type: "select",
              value: tree.style ?? "square",
              options: [
                { value: "square", label: localize("talent-points.talent-tree-editor.style-square") },
                { value: "circle", label: localize("talent-points.talent-tree-editor.style-circle") },
              ],
            },
            {
              name: "independentPoints",
              label: localize("talent-points.talent-tree-editor.independent-points"),
              hint: localize("talent-points.talent-tree-editor.independent-points-hint"),
              type: "checkbox",
              value: Boolean(tree.independentPoints),
            },
            {
              name: "showPointsInGroup",
              label: localize("talent-points.talent-tree-editor.show-points-in-group"),
              hint: localize("talent-points.talent-tree-editor.show-points-in-group-hint"),
              type: "checkbox",
              value: Boolean(tree.showPointsInGroup),
            },
          ],
        },
      ],
    });

    if (!result) return;

    await this.repository.updateSettings({
      name: asString(result.name).trim() || tree.name,
      description: asString(result.description),
      pointsImage: asString(result.pointsImage),
      linkedTalentRule: result.linkedTalentRule === "all" ? "all" : "some",
      multipleItemsRule: result.multipleItemsRule === "one" ? "one" : "all",
      style: result.style === "circle" ? "circle" : "square",
      independentPoints: Boolean(result.independentPoints),
      showPointsInGroup: Boolean(result.showPointsInGroup),
    });

    await this.render(true);
  }

  private async openGroupDialog(groupId: string): Promise<void> {
    const group = this.repository.getGroup(groupId);
    if (!group) return;

    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.edit-group-title", { name: group.name }),
      sections: [
        {
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.group-name"),
              type: "text",
              value: group.name,
            },
            {
              name: "color",
              label: localize("talent-points.talent-tree-editor.group-color"),
              type: "color",
              value: group.color,
            },
            {
              name: "image",
              label: localize("talent-points.talent-tree-editor.group-image"),
              hint: localize("talent-points.talent-tree-editor.group-image-hint"),
              type: "file",
              value: group.image ?? "",
            },
            {
              name: "blurBackground",
              label: localize("talent-points.talent-tree-editor.group-blur"),
              type: "checkbox",
              value: Boolean(group.blurBackground),
            },
            {
              name: "sound",
              label: localize("talent-points.talent-tree-editor.group-sound"),
              hint: localize("talent-points.talent-tree-editor.group-sound-hint"),
              type: "file",
              value: group.sound ?? "",
            },
            {
              name: "minRows",
              label: localize("talent-points.talent-tree-editor.group-min-rows"),
              type: "number",
              min: 1,
              value: group.minRows,
            },
            {
              name: "minCols",
              label: localize("talent-points.talent-tree-editor.group-min-cols"),
              type: "number",
              min: 1,
              value: group.minCols,
            },
          ],
        },
      ],
    });

    if (!result) return;

    await this.repository.updateGroup(groupId, {
      name: asString(result.name).trim() || group.name,
      color: asString(result.color) || group.color,
      image: asString(result.image),
      blurBackground: Boolean(result.blurBackground),
      sound: asString(result.sound),
      minRows: Math.max(1, asNumber(result.minRows, group.minRows)),
      minCols: Math.max(1, asNumber(result.minCols, group.minCols)),
    });

    await this.render(true);
  }

  private async openTalentDialog(talentId: string): Promise<void> {
    this.repository.refresh();
    const tree = this.repository.definition;
    const talent = this.repository.getTalent(talentId);
    if (!talent) return;

    const groupOptions = tree.groups.map((group) => ({
      value: group.id,
      label: group.name,
    }));

    const talentOptions = tree.talents
      .filter((candidate) => candidate.id !== talentId)
      .map((candidate) => ({
        value: candidate.id,
        label: candidate.name,
      }));

    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.edit-talent-title", { name: talent.name }),
      width: 760,
      sections: [
        {
          legend: localize("talent-points.talent-tree-editor.section-identity"),
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.talent-name"),
              type: "text",
              value: talent.name,
            },
            {
              name: "description",
              label: localize("talent-points.talent-tree-editor.talent-description"),
              type: "textarea",
              value: talent.description ?? "",
            },
            {
              name: "image",
              label: localize("talent-points.talent-tree-editor.talent-image"),
              type: "file",
              value: talent.image ?? "",
            },
            {
              name: "groupId",
              label: localize("talent-points.talent-tree-editor.talent-group"),
              type: "select",
              value: talent.groupId,
              options: groupOptions,
            },
            {
              name: "row",
              label: localize("talent-points.talent-tree-editor.talent-row"),
              type: "number",
              min: 0,
              value: talent.row,
            },
            {
              name: "col",
              label: localize("talent-points.talent-tree-editor.talent-col"),
              type: "number",
              min: 0,
              value: talent.col,
            },
            {
              name: "color",
              label: localize("talent-points.talent-tree-editor.talent-color"),
              hint: localize("talent-points.talent-tree-editor.talent-color-hint"),
              type: "color",
              value: talent.color ?? "",
            },
            {
              name: "style",
              label: localize("talent-points.talent-tree-editor.talent-style"),
              type: "select",
              value: talent.style ?? "default",
              options: [
                { value: "default", label: localize("talent-points.talent-tree-editor.style-default") },
                { value: "square", label: localize("talent-points.talent-tree-editor.style-square") },
                { value: "circle", label: localize("talent-points.talent-tree-editor.style-circle") },
              ],
            },
            {
              name: "sound",
              label: localize("talent-points.talent-tree-editor.talent-sound"),
              type: "file",
              value: talent.sound ?? "",
            },
          ],
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-rules"),
          fields: [
            {
              name: "maxPoints",
              label: localize("talent-points.talent-tree-editor.talent-points"),
              hint: localize("talent-points.talent-tree-editor.talent-points-hint"),
              type: "number",
              min: 1,
              value: talent.maxPoints,
            },
            {
              name: "allowIncompleteProgression",
              label: localize("talent-points.talent-tree-editor.allow-incomplete"),
              hint: localize("talent-points.talent-tree-editor.allow-incomplete-hint"),
              type: "number",
              min: 0,
              value: talent.allowIncompleteProgression ?? 0,
            },
            {
              name: "minimumPointsInGroup",
              label: localize("talent-points.talent-tree-editor.minimum-group"),
              hint: localize("talent-points.talent-tree-editor.minimum-group-hint"),
              type: "number",
              min: 0,
              value: talent.minimumPointsInGroup ?? 0,
            },
            {
              name: "mutualExclusion",
              label: localize("talent-points.talent-tree-editor.mutual-exclusion"),
              hint: localize("talent-points.talent-tree-editor.mutual-exclusion-hint"),
              type: "number",
              min: 0,
              value: talent.mutualExclusion ?? 0,
            },
            {
              name: "linkedTalentRule",
              label: localize("talent-points.talent-tree-editor.talent-linked-rule"),
              hint: localize("talent-points.talent-tree-editor.talent-linked-rule-hint"),
              type: "text",
              value: talentRuleValue(talent.linkedTalentRule),
              placeholder: "some | all | 2",
            },
            {
              name: "requiredTalents",
              label: localize("talent-points.talent-tree-editor.required-talents"),
              hint: localize("talent-points.talent-tree-editor.required-talents-hint"),
              type: "multiselect",
              value: talent.requiredTalents ?? [],
              options: talentOptions,
            },
            {
              name: "lockoutTalents",
              label: localize("talent-points.talent-tree-editor.lockout-talents"),
              hint: localize("talent-points.talent-tree-editor.lockout-talents-hint"),
              type: "multiselect",
              value: talent.lockoutTalents ?? [],
              options: talentOptions,
            },
            {
              name: "requirements",
              label: localize("talent-points.talent-tree-editor.requirements"),
              hint: localize("talent-points.talent-tree-editor.requirements-hint"),
              type: "requirements",
              value: talent.requirements ?? [],
            },
          ],
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-effects"),
          fields: [
            {
              name: "itemUuids",
              label: localize("talent-points.talent-tree-editor.items"),
              hint: localize("talent-points.talent-tree-editor.items-hint"),
              type: "uuid-list",
              value: talent.itemUuids ?? [],
            },
            {
              name: "conditionScript",
              label: localize("talent-points.talent-tree-editor.condition-script"),
              hint: localize("talent-points.talent-tree-editor.condition-script-hint"),
              type: "script",
              value: talent.conditionScript ?? "",
            },
            {
              name: "onUnlockScript",
              label: localize("talent-points.talent-tree-editor.unlock-script"),
              hint: localize("talent-points.talent-tree-editor.unlock-script-hint"),
              type: "script",
              value: talent.onUnlockScript ?? "",
            },
          ],
        },
      ],
    });

    if (!result) return;

    const draft: TalentDraft = {
      name: asString(result.name).trim() || talent.name,
      description: asString(result.description),
      image: asString(result.image),
      groupId: asString(result.groupId) || talent.groupId,
      row: Math.max(0, asNumber(result.row, talent.row)),
      col: Math.max(0, asNumber(result.col, talent.col)),
      maxPoints: Math.max(1, asNumber(result.maxPoints, 1)),
      allowIncompleteProgression: Math.max(0, asNumber(result.allowIncompleteProgression, 0)),
      minimumPointsInGroup: Math.max(0, asNumber(result.minimumPointsInGroup, 0)),
      requirements: (result.requirements ?? []) as TalentRequirement[],
      requiredTalents: ((result.requiredTalents ?? []) as string[]).filter((id) => id !== talentId),
      linkedTalentRule: parseTalentRule(result.linkedTalentRule),
      lockoutTalents: ((result.lockoutTalents ?? []) as string[]).filter((id) => id !== talentId),
      mutualExclusion: Math.max(0, asNumber(result.mutualExclusion, 0)),
      conditionScript: asString(result.conditionScript),
      onUnlockScript: asString(result.onUnlockScript),
      itemUuids: (result.itemUuids ?? []) as string[],
      color: asString(result.color),
      style: normalizeTalentStyle(result.style),
      sound: asString(result.sound),
    };

    await this.repository.saveTalent(talentId, draft);
    await this.render(true);
  }

  private drawLinks(): void {
    const tree = this.repository.refresh();
    const edges = getTalentEdges(tree.talents);

    for (const group of tree.groups) {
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
        const source = tree.talents.find((talent) => talent.id === edge.from);
        const target = tree.talents.find((talent) => talent.id === edge.to);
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
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;

        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        line.setAttribute("stroke", group.color);
        line.setAttribute("stroke-width", String(TALENT_LINE_WIDTH));

        const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
        arrow.setAttribute("d", "M-3,-3 L-3,3 L3,0 Z");
        arrow.setAttribute("fill", group.color);
        arrow.setAttribute("stroke", "black");
        arrow.setAttribute("stroke-width", "1");
        arrow.setAttribute(
          "transform",
          `translate(${mx}, ${my}) rotate(${(Math.atan2(y1 - y2, x1 - x2) * 180) / Math.PI})`,
        );

        svg.appendChild(line);
        svg.appendChild(arrow);
      }

      groupElement.appendChild(svg);
    }
  }
}

export function openTalentTreeEditor(journal: any): TalentTreeEditor {
  const app = new TalentTreeEditor(journal);
  app.render(true);
  return app;
}
