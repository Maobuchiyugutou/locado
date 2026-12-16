import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalPriority,
  isImportantPriority,
  isUrgentPriority,
  priorityForQuadrant,
} from "../src/priority.ts";

test("四象限与 priority 双向映射且 priority 可独立推导重要紧急", () => {
  const quadrants = [
    { important: false, urgent: false, priority: 0 },
    { important: false, urgent: true, priority: 1 },
    { important: true, urgent: false, priority: 3 },
    { important: true, urgent: true, priority: 5 },
  ];
  for (const { important, urgent, priority } of quadrants) {
    assert.equal(priorityForQuadrant(important, urgent), priority);
    assert.equal(isImportantPriority(priority), important);
    assert.equal(isUrgentPriority(priority), urgent);
    assert.equal(canonicalPriority(priority), priority);
  }
});

test("显式四象限优先于冲突的旧 priority", () => {
  const cases = [
    [0, true, true, 5],
    [5, false, false, 0],
    [1, true, false, 3],
    [3, false, true, 1],
    [0, true, undefined, 3],
    [0, undefined, true, 1],
    [5, false, undefined, 1],
    [5, undefined, false, 3],
    [1, true, undefined, 5],
    [1, undefined, false, 0],
    [3, false, undefined, 0],
    [3, undefined, true, 5],
  ];
  for (const [priority, important, urgent, expected] of cases) {
    assert.equal(
      canonicalPriority(priority, important, urgent),
      expected,
      JSON.stringify({ priority, important, urgent }),
    );
  }
});

test("非法 priority 和旧布尔值不覆盖有效回退", () => {
  assert.equal(canonicalPriority(undefined), 0);
  assert.equal(canonicalPriority(99), 0);
  assert.equal(canonicalPriority(5, "yes", null), 5);
  assert.equal(canonicalPriority(3, false, null), 0);
});
