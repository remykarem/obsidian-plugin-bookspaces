// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { setScrollLock } from "../../../src/panel/gestures/touchDragDom";

function fake() {
  const classes = new Set<string>();
  return {
    scrollTop: 0,
    classes,
    toggleClass(c: string, on: boolean) {
      if (on) classes.add(c);
      else classes.delete(c);
    },
  };
}

describe("setScrollLock", () => {
  it("adds and removes the class on every element and leaves scrollTop alone", () => {
    const body = fake();
    const root = fake();
    body.scrollTop = 321;
    setScrollLock([body, root], true);
    expect(body.classes.has("is-drag-locked")).toBe(true);
    expect(root.classes.has("is-drag-locked")).toBe(true);
    expect(body.scrollTop).toBe(321);
    setScrollLock([body, root], false);
    expect(body.classes.size + root.classes.size).toBe(0);
    expect(body.scrollTop).toBe(321);
  });
});
