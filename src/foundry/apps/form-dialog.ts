import { TEMPLATE_ROOT } from "../../constants";
import {
  formatRequirementsText,
  parseRequirementsText,
} from "../../core/requirements";
import type { TalentRequirement } from "../../core/types";
import { localize } from "../utils";
import { HandlebarsApplication } from "./base-app";

export type FormFieldType =
  | "text"
  | "number"
  | "checkbox"
  | "color"
  | "select"
  | "multiselect"
  | "file"
  | "textarea"
  | "script"
  | "requirements"
  | "uuid-list";

export interface FormFieldOption {
  value: string;
  label: string;
  selected?: boolean;
}

export interface FormField {
  name: string;
  label: string;
  type: FormFieldType;
  value?: unknown;
  hint?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  options?: FormFieldOption[];
}

export interface FormSection {
  legend?: string;
  fields: FormField[];
}

export interface FormDialogOptions {
  title: string;
  sections: FormSection[];
  width?: number;
  submitLabel?: string;
  cancelLabel?: string;
}

interface PreparedField extends FormField {
  isText: boolean;
  isNumber: boolean;
  isCheckbox: boolean;
  isColor: boolean;
  isSelect: boolean;
  isMultiSelect: boolean;
  isFile: boolean;
  isTextarea: boolean;
  isScript: boolean;
  isRequirements: boolean;
  isUuidList: boolean;
  checked: boolean;
  displayValue: string;
  rows: number;
  options: FormFieldOption[];
}

interface PreparedSection {
  legend?: string;
  fields: PreparedField[];
}

function toDisplayValue(field: FormField): string {
  if (field.type === "requirements") {
    return formatRequirementsText((field.value ?? []) as TalentRequirement[]);
  }

  if (field.type === "uuid-list") {
    return Array.isArray(field.value) ? field.value.join("\n") : String(field.value ?? "");
  }

  if (field.type === "multiselect" || field.type === "select") {
    return String(field.value ?? "");
  }

  return String(field.value ?? "");
}

function prepareField(field: FormField): PreparedField {
  const value = field.value;
  const values = Array.isArray(value) ? value.map(String) : [];
  const options = (field.options ?? []).map((option) => ({
    ...option,
    selected: values.length > 0 ? values.includes(option.value) : option.value === String(value ?? ""),
  }));

  return {
    ...field,
    isText: field.type === "text" || field.type === "file",
    isNumber: field.type === "number",
    isCheckbox: field.type === "checkbox",
    isColor: field.type === "color",
    isSelect: field.type === "select",
    isMultiSelect: field.type === "multiselect",
    isFile: field.type === "file",
    isTextarea: field.type === "textarea",
    isScript: field.type === "script",
    isRequirements: field.type === "requirements",
    isUuidList: field.type === "uuid-list",
    checked: Boolean(value),
    displayValue: toDisplayValue(field),
    rows: field.rows ?? (field.type === "script" ? 8 : field.type === "textarea" || field.type === "requirements" ? 5 : 3),
    options,
  };
}

function prepareSections(sections: FormSection[]): PreparedSection[] {
  return sections.map((section) => ({
    ...section,
    fields: section.fields.map(prepareField),
  }));
}

function splitList(value: string): string[] {
  return [...new Set(value.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean))];
}

/**
 * Small typed form dialog built on ApplicationV2 + Handlebars.
 *
 * It is intentionally generic so every editor can share the same behaviour
 * instead of each app implementing its own form plumbing.
 */
export class FormDialogApp extends HandlebarsApplication {
  static DEFAULT_OPTIONS = {
    classes: ["talent-points-form-dialog"],
    tag: "form",
    window: {
      frame: true,
      positioned: true,
      minimizable: false,
      resizable: true,
      icon: "fas fa-pen-to-square",
    },
    position: {
      width: 640,
      height: "auto",
    },
    form: {
      handler: FormDialogApp.handleSubmit,
      closeOnSubmit: false,
      submitOnChange: false,
    },
    actions: {
      cancel: FormDialogApp.cancel,
    },
  };

  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/form-dialog.hbs`,
    },
  };

  private readonly optionsData: FormDialogOptions;
  private readonly sections: PreparedSection[];
  private readonly promise: Promise<Record<string, unknown> | null>;
  private resolvePromise!: (value: Record<string, unknown> | null) => void;
  private finished = false;

  constructor(options: FormDialogOptions) {
    super({
      window: { title: options.title },
      position: { width: options.width ?? 640 },
    });

    this.optionsData = options;
    this.sections = prepareSections(options.sections);
    this.promise = new Promise((resolve) => {
      this.resolvePromise = resolve;
    });
  }

  static open(options: FormDialogOptions): Promise<Record<string, unknown> | null> {
    const app = new FormDialogApp(options);
    app.render(true);
    return app.promise;
  }

  static cancel(this: FormDialogApp): void {
    this.finish(null);
  }

  get result(): Promise<Record<string, unknown> | null> {
    return this.promise;
  }

  async _prepareContext(): Promise<Record<string, unknown>> {
    const buttons = [
      {
        type: "submit",
        action: "submit",
        label: this.optionsData.submitLabel ?? localize("talent-points.form.save"),
        icon: "fas fa-check",
      },
      {
        type: "button",
        action: "cancel",
        label: this.optionsData.cancelLabel ?? localize("talent-points.form.cancel"),
        icon: "fas fa-times",
      },
    ];

    return {
      sections: this.sections,
      buttons,
    };
  }

  static async handleSubmit(
    this: FormDialogApp,
    _event?: Event | SubmitEvent,
    _form?: HTMLFormElement,
    _formData?: unknown,
  ): Promise<void> {
    this.finish(this.collect());
  }

  private collect(): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const section of this.sections) {
      for (const field of section.fields) {
        const element = this.element.querySelector(
          `[name="${field.name}"]`,
        ) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;

        if (!element) {
          if (field.isCheckbox) result[field.name] = false;
          continue;
        }

        if (field.isCheckbox) {
          result[field.name] = (element as HTMLInputElement).checked;
        } else if (field.isMultiSelect) {
          result[field.name] = Array.from((element as HTMLSelectElement).selectedOptions).map(
            (option) => option.value,
          );
        } else if (field.isNumber) {
          const numeric = Number(element.value);
          result[field.name] = Number.isFinite(numeric) ? numeric : 0;
        } else if (field.isRequirements) {
          result[field.name] = parseRequirementsText(element.value);
        } else if (field.isUuidList) {
          result[field.name] = splitList(element.value);
        } else {
          result[field.name] = element.value;
        }
      }
    }

    return result;
  }

  private finish(value: Record<string, unknown> | null): void {
    if (this.finished) return;
    this.finished = true;
    this.resolvePromise(value);
    void this.close();
  }

  _onClose(): void {
    if (!this.finished) {
      this.finished = true;
      this.resolvePromise(null);
    }
    super._onClose();
  }
}
