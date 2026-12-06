// Pure planner: which vault file makes a missing link resolve (SPEC.md section 5).
// No Obsidian imports, no Node APIs. The link text is never changed; the file is made to fit it.
import type { Target } from "../core/parser";
import { CONCEPTS_NAME, MANIFEST_NAME } from "../core/manifestName";

export type MissingPlan =
  | { ok: true; kind: "name"; name: string } // `[[Note]]`: folder still to be chosen by the caller
  | { ok: true; kind: "path"; path: string } // a vault-relative path, ready to create
  | { ok: false; reason: string };

const fail = (reason: string): MissingPlan => ({ ok: false, reason });

/** Characters no file system (Windows, iOS, Android) accepts in a name, plus control characters. */
const BAD_CHARS = /[\\:*?"<>|\u0000-\u001f]/;
const ATTACHMENT_EXT = /\.(png|jpe?g|gif|svg|webp|bmp|pdf|mp3|wav|m4a|ogg|mp4|webm|mov|mkv|canvas|base|zip|csv|json|txt)$/i;

function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** Reason a single path segment can't be a file or folder name, or null when it is fine. */
function badSegment(seg: string): string | null {
  if (seg === "..") return "the link points outside the book";
  if (BAD_CHARS.test(seg)) return "the link contains characters a file name can't have";
  if (seg !== seg.trim() || seg.endsWith(".")) return "a name in the link ends with a space or dot";
  return null;
}

/** The file name is the last segment; it must be a Markdown note with a real name. */
function checkFileName(name: string): string | null {
  if (!/\.md$/i.test(name)) return "only Markdown (.md) pages can be created";
  if (name.slice(0, -3).trim() === "") return "the link has no file name";
  if (name.toLowerCase() === MANIFEST_NAME.toLowerCase()) return `${MANIFEST_NAME} is not a page`;
  if (name.toLowerCase() === CONCEPTS_NAME.toLowerCase()) return `${CONCEPTS_NAME} is not a page`;
  return null;
}

/**
 * Resolve `rel` against `folder` (the BOOKSPACE.md folder, "" for the vault root). Refuses anything
 * that climbs above `folder`, is absolute, or hides `..` behind encoding.
 */
export function planMdLink(rel: string, folder: string): MissingPlan {
  const decoded = safeDecode(rel.split("#")[0].split("?")[0]);
  if (decoded === null) return fail("the link is not valid");
  if (decoded.trim() === "") return fail("the link is empty");
  if (decoded.startsWith("/") || /^[a-z]:/i.test(decoded)) return fail("the link is an absolute path");
  const out: string[] = [];
  for (const seg of decoded.split("/")) {
    if (seg === "" || seg === ".") continue;
    const bad = badSegment(seg);
    if (bad) return fail(bad);
    out.push(seg);
  }
  if (out.length === 0) return fail("the link is empty");
  const why = checkFileName(out[out.length - 1]);
  if (why) return fail(why);
  return { ok: true, kind: "path", path: [...(folder ? [folder] : []), ...out].join("/") };
}

/** `[[Note]]` or `[[a/b/Note]]`. With a folder in the link the path is vault-relative, as in Obsidian. */
export function planWikiLink(link: string): MissingPlan {
  const name = link.trim();
  if (name === "") return fail("the link is empty");
  if (name.startsWith("/")) return fail("the link is an absolute path");
  if (ATTACHMENT_EXT.test(name)) return fail("only Markdown (.md) pages can be created");
  const segs = name.split("/");
  for (const seg of segs) {
    const bad = badSegment(seg);
    if (bad) return fail(bad);
    if (seg === "") return fail("the link has an empty folder name");
  }
  const file = /\.md$/i.test(name) ? name : `${name}.md`;
  const why = checkFileName(file.slice(file.lastIndexOf("/") + 1));
  if (why) return fail(why);
  return segs.length === 1 ? { ok: true, kind: "name", name: file } : { ok: true, kind: "path", path: file };
}

export function planMissingTarget(target: Target, folder: string): MissingPlan {
  if (target.kind === "external") return fail("this is a web link");
  return target.kind === "wikilink" ? planWikiLink(target.link) : planMdLink(target.path, folder);
}

/**
 * Why `path` can't be created, or null when it can. `allPaths` is every path in the vault.
 * Existing means the same path in any letter case; for a bare `[[Note]]` any file with that
 * name in another folder counts too, since the link would then be ambiguous.
 */
export function findConflict(allPaths: string[], path: string, bare: boolean): string | null {
  const want = path.toLowerCase();
  const wantName = want.slice(want.lastIndexOf("/") + 1);
  for (const p of allPaths) {
    const low = p.toLowerCase();
    if (low === want) return "A file with that name already exists.";
    if (bare && low.slice(low.lastIndexOf("/") + 1) === wantName) return "More than one page could match this link.";
    if (want.startsWith(low + "/")) return `"${p}" is a file, not a folder.`;
  }
  return null;
}
