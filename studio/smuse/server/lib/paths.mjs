import path from 'node:path';
import { ROOT, OUT_DIR, UPLOADS_DIR } from '../config.mjs';
import { outDir } from '../services/settings.mjs';
import { db } from '../store/db.mjs';

/**
 * Resolve a project-relative path, but only if it stays inside out/, the configured output folder or uploads/.
 * Returns the absolute path or null. Guards every serve / reveal / delete.
 * ponytail: only default + current output folder; files in an earlier custom folder stop showing after a switch.
 * Keep a list of past folders if that bites.
 */
export function safePath(rel, dirs = [OUT_DIR, outDir(), UPLOADS_DIR, ...db.projects.map(p => p.dir).filter(Boolean)]) {
  const abs = path.resolve(ROOT, String(rel));
  return dirs.some(d => abs.startsWith(d + path.sep)) ? abs : null;
}

/** Project-relative path for storing in data.json. */
export const toRel = abs => path.relative(ROOT, abs);

/** "Áo polo Đen!" -> "ao-polo-den" (folder names for projects). */
export function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'project';
}

/**
 * The project's own folder if one was picked; a campaign product project: <parent folder>/<campaign>/<product>;
 * else <output folder>/<slug>. A product project whose parent was deleted falls back to the top level.
 */
export function projectDir(project) {
  if (project.dir) return project.dir;
  const parent = project.parentId && db.projects.find(p => p.id === project.parentId);
  return parent ? path.join(projectDir(parent), project.group || 'chien-dich', slug(project.name)) : path.join(outDir(), slug(project.name));
}

/** Keep letters (any script), digits, dot, dash, underscore. */
export const safeFileName = s => String(s).replace(/[^\p{L}\p{N}._-]+/gu, '_');
