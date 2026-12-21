import { APP_IDS, TEMPLATE_ROOT } from "../../constants";
import {
  JournalTalentTreeRepository,
  listTalentTrees,
  readTalentTree,
} from "../tree-repository";
import { confirmDialog, localize, notify } from "../utils";
import { HandlebarsApplication } from "./base-app";
import { FormDialogApp } from "./form-dialog";
import { TalentTreeEditor } from "./talent-tree-editor";

export class TalentManager extends HandlebarsApplication {
  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.manager],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-manager.title",
      icon: "fas fa-list",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"],
    },
    position: {
      width: 680,
      height: 520,
    },
  };

  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.manager}.hbs`,
    },
  };

  async _prepareContext(): Promise<Record<string, unknown>> {
    const trees = listTalentTrees(false).map((journal) => {
      const tree = readTalentTree(journal);
      return {
        uuid: tree.id,
        name: tree.name,
        description: tree.description ?? "",
        groups: tree.groups.length,
        talents: tree.talents.length,
      };
    });

    return { trees };
  }

  _onRender(): void {
    super._onRender();

    (this.element.querySelector("[data-tp-action='create']") as HTMLElement | null)?.addEventListener(
      "click",
      (event: Event) => {
        event.preventDefault();
        void this.createTree();
      },
    );

    const editButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='edit']"),
    ) as HTMLElement[];

    for (const button of editButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = (event.currentTarget as HTMLElement).dataset.uuid;
        if (uuid) void this.editTree(uuid);
      });
    }

    const permissionButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='permissions']"),
    ) as HTMLElement[];

    for (const button of permissionButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = (event.currentTarget as HTMLElement).dataset.uuid;
        if (uuid) void this.editPermissions(uuid);
      });
    }

    const deleteButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='delete']"),
    ) as HTMLElement[];

    for (const button of deleteButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = (event.currentTarget as HTMLElement).dataset.uuid;
        if (uuid) void this.deleteTree(uuid);
      });
    }
  }

  private async createTree(): Promise<void> {
    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-manager.new-tree-title"),
      sections: [
        {
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-manager.tree-name"),
              type: "text",
              placeholder: localize("talent-points.talent-manager.tree-name-placeholder"),
            },
            {
              name: "description",
              label: localize("talent-points.talent-manager.tree-description"),
              type: "textarea",
              rows: 3,
            },
          ],
        },
      ],
      submitLabel: localize("talent-points.form.create"),
    });

    if (!result) return;

    await JournalTalentTreeRepository.create(
      String(result.name ?? ""),
      String(result.description ?? ""),
    );
    await this.render(true);
  }

  private async editTree(uuid: string): Promise<void> {
    const document = await fromUuid(uuid);
    if (!document) return;
    new TalentTreeEditor(document).render(true);
  }

  private async editPermissions(uuid: string): Promise<void> {
    const document = await fromUuid(uuid);
    if (!document) return;

    const OwnershipConfig =
      foundry.applications?.apps?.DocumentOwnershipConfig ??
      (globalThis as any).DocumentOwnershipConfig;
    if (!OwnershipConfig) {
      notify("warn", localize("talent-points.talent-manager.permissions"));
      return;
    }

    new OwnershipConfig({ document }).render(true);
  }

  private async deleteTree(uuid: string): Promise<void> {
    const document = await fromUuid(uuid);
    if (!document) return;

    const confirmed = await confirmDialog(
      localize("talent-points.talent-manager.delete-title"),
      localize("talent-points.talent-manager.delete-content", { name: document.name }),
    );
    if (!confirmed) return;

    await document.delete();
    notify("info", localize("talent-points.notifications.tree-deleted", { name: document.name }));
    await this.render(true);
  }
}
