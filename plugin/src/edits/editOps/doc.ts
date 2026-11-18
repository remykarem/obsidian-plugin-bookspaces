// Shared document model for the text-edit layer: line splitting, eol handling, small helpers.
import { parseBookspace, type Node } from "../../core/parser";

export interface EditResult {
  text: string;
  /** New 0-based line of the affected entry (or inserted line). */
  line: number;
}

export const ITEM = /^([ \t]*)([-*+])([ \t]+)(.*)$/;
export const SEP = /^-{3,}\s*$/;
export const PART = /^#[ \t]+/;

export interface Doc {
  lines: string[];
  eol: string;
  body: number; // first line after frontmatter
  nodes: Node[];
}

function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.replace(/^﻿/, "").trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") return i + 1;
  }
  return 0;
}

export function load(text: string): Doc {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  return { lines, eol, body: frontmatterEnd(lines), nodes: parseBookspace(text).nodes };
}

export const out = (d: Doc, lines: string[], line: number): EditResult => ({
  text: lines.join(d.eol),
  line,
});

export const blank = (s: string | undefined) => s === undefined || s.trim() === "";
export const indentOf = (s: string) => /^[ \t]*/.exec(s)![0];
export const bulletOf = (s: string) => ITEM.exec(s)?.[2] ?? "-";

export function clean(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}
