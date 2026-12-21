export class HandlebarsApplication extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2,
) {
  constructor(options: Record<string, unknown> = {}) {
    super(options);
  }
}
