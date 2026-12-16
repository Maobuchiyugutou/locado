import type { Priority } from "./types.ts";

function asPriority(priority: unknown): Priority {
  return priority === 1 || priority === 3 || priority === 5 ? priority : 0;
}

export function isImportantPriority(priority: Priority): boolean {
  return priority === 3 || priority === 5;
}

export function isUrgentPriority(priority: Priority): boolean {
  return priority === 1 || priority === 5;
}

export function priorityForQuadrant(important: boolean, urgent: boolean): Priority {
  if (important) return urgent ? 5 : 3;
  return urgent ? 1 : 0;
}

export function canonicalPriority(priority: unknown, important?: boolean, urgent?: boolean): Priority {
  const previous = asPriority(priority);
  return priorityForQuadrant(
    typeof important === "boolean" ? important : isImportantPriority(previous),
    typeof urgent === "boolean" ? urgent : isUrgentPriority(previous),
  );
}
