const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

export type SuggestedRole = "before" | "after" | "general";

export function suggestPhotoRole(input: {
  capturedAt: string | null;
  completedAt: string | null;
  index: number;
  count: number;
}): { role: SuggestedRole; reason: string } {
  if (input.capturedAt && input.completedAt) {
    const captured = Date.parse(input.capturedAt);
    const completed = Date.parse(input.completedAt);
    if (Number.isFinite(captured) && Number.isFinite(completed)) {
      if (completed - captured > TWO_DAYS_MS) {
        return { role: "before", reason: "Taken more than 2 days before the job was completed." };
      }
      return { role: "general", reason: "Taken on the job day, so it has no before or after label." };
    }
  }
  if (!input.capturedAt && input.count >= 2) {
    if (input.index === 0) return { role: "before", reason: "No capture time. First attachment, suggested as before." };
    if (input.index === input.count - 1) return { role: "after", reason: "No capture time. Last attachment, suggested as after." };
  }
  return { role: "general", reason: "No capture time to compare with the completed job." };
}

export function flagForFileType(fileType: string | undefined, contentType: string): string {
  const type = `${fileType || ""} ${contentType}`.toLowerCase();
  if (type.includes("png")) return "screenshot";
  return "";
}
