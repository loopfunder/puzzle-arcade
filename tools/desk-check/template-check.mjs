import { basename, join } from 'node:path';
import { verdict } from './game.mjs';
export async function runTemplateCheck({ text, itemId, path, root }) {
  try {
    return verdict(text, itemId, join(root, 'desk/items'), join(root, 'games'), basename(path));
  } catch (e) {
    return { stage: 'game', item_id: itemId, accepted: false, reason: e.message };
  }
}
