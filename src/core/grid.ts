import type {
  GridCell,
  GridLayout,
  GroupLayout,
  TalentDefinition,
  TalentEdge,
  TalentGroup,
  TalentTreeDefinition,
} from "./types";

function safeCell(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value as number)) : 0;
}

/**
 * Builds the grid for a group.
 *
 * The grid always contains at least `minRows` and `minCols`. Empty cells are
 * still returned so templates can render drop targets in the editor.
 */
export function buildGrid(
  group: TalentGroup,
  talents: TalentDefinition[],
): GridLayout {
  const groupTalents = talents.filter((talent) => talent.groupId === group.id);
  const maxRow = groupTalents.reduce((max, talent) => Math.max(max, safeCell(talent.row)), 0);
  const maxCol = groupTalents.reduce((max, talent) => Math.max(max, safeCell(talent.col)), 0);

  const rows = Math.max(1, group.minRows || 1, maxRow + 1);
  const cols = Math.max(1, group.minCols || 1, maxCol + 1);
  const byPosition = new Map<string, TalentDefinition>();

  for (const talent of groupTalents) {
    byPosition.set(`${safeCell(talent.row)}:${safeCell(talent.col)}`, talent);
  }

  const cells: GridCell[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push({
        row,
        col,
        talent: byPosition.get(`${row}:${col}`),
      });
    }
  }

  return {
    rows,
    cols,
    gridTemplate: `repeat(${rows}, 1fr) / repeat(${cols}, 1fr)`,
    cells,
  };
}

export function buildGroupLayouts(tree: TalentTreeDefinition): GroupLayout[] {
  return tree.groups.map((group) => ({
    ...group,
    ...buildGrid(group, tree.talents),
  }));
}

/** Returns a unique, undirected list of links between talents. */
export function getTalentEdges(talents: TalentDefinition[]): TalentEdge[] {
  const seen = new Set<string>();
  const edges: TalentEdge[] = [];

  for (const talent of talents) {
    for (const required of talent.requiredTalents ?? []) {
      if (!required || required === talent.id) continue;
      const key = [talent.id, required].sort().join("::");
      if (seen.has(key)) continue;

      seen.add(key);
      edges.push({ from: talent.id, to: required });
    }
  }

  return edges;
}

/** Returns the talent in a group at the requested coordinates, if any. */
export function getTalentAt(
  talents: TalentDefinition[],
  groupId: string,
  row: number,
  col: number,
): TalentDefinition | undefined {
  return talents.find(
    (talent) =>
      talent.groupId === groupId &&
      safeCell(talent.row) === safeCell(row) &&
      safeCell(talent.col) === safeCell(col),
  );
}

export function getNextFreeCell(
  group: TalentGroup,
  talents: TalentDefinition[],
): { row: number; col: number } {
  const layout = buildGrid(group, talents);
  for (const cell of layout.cells) {
    if (!cell.talent) return { row: cell.row, col: cell.col };
  }

  return { row: layout.rows, col: 0 };
}
