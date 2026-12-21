/**
 * Minimal ambient declarations for the Foundry VTT globals used by this module.
 *
 * We intentionally keep them small and permissive instead of pulling a large
 * version-specific type package. The domain layer is fully typed; only the
 * Foundry boundary uses these globals.
 */

declare const game: any;
declare const ui: any;
declare const Hooks: any;
declare const foundry: any;
declare const CONST: any;
declare const JournalEntry: any;
declare const Item: any;
declare const fromUuid: (uuid: string) => Promise<any>;
declare const fromUuidSync: (uuid: string) => any;
declare const renderTemplate: (path: string, data: unknown) => Promise<string>;
declare const Handlebars: any;
declare const TextEditor: any;

interface Window {
  talentPoints?: unknown;
}
