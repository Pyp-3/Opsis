import type { ModelEdits, ModelScene, Town } from '@opsis/schema';

/** Offline examples share the review and validation path used by providers. */
export function exampleTown(text: string, scene: ModelScene): ModelEdits | null {
  const prompt = text
    .toLowerCase()
    .replace(/\bdata\s+packets?\b/g, 'packets')
    .replace(/\b(?:no|without) (?:a |any )?flow ?chart\b/g, '');
  const named = /\b(town|city|village)\b/.test(prompt);
  const size = prompt.match(/(\d+)\s*(?:x|×|by)\s*(\d+)/);
  if (/\b(flow ?chart|explain|floor plan|2d)\b/.test(prompt)) return null;
  if (
    !named &&
    !(
      scene.town &&
      (size ||
        /\b(cars?|vehicles?|traffic|packets?|network|crossings?|bridge|skyline|seed|capacity)\b/.test(
          prompt,
        ))
    )
  )
    return null;
  const edits: ModelEdits = { reply: 'Review the town grid and skyline.', remove: [], upsert: [] };
  if (/\b(remove|delete|clear) (?:the )?(town|city|village)\b/.test(prompt)) {
    return { ...edits, removeTown: true, reply: 'Remove the town and keep individual parts.' };
  }
  const town: Partial<Town> = {};
  if (size) {
    town.columns = Number(size[1]);
    town.rows = Number(size[2]);
  } else {
    const count = Number(prompt.match(/(\d+)\s+buildings?\b/)?.[1]);
    if (count) {
      let rows = Math.floor(Math.sqrt(count));
      while (rows > 1 && rows <= 64 && count % rows) rows--;
      town.rows = rows;
      town.columns = count / rows;
    }
  }
  const seed = prompt.match(/seed\s*(\d+)/),
    levels = prompt.match(/(\d+)\s*(?:floors|levels)/),
    capacity = prompt.match(/capacity\s*(\d+)/);
  if (seed) town.seed = Number(seed[1]);
  if (levels) town.levels = Number(levels[1]);
  if (capacity) town.capacity = Number(capacity[1]);
  const off =
    '(?:no|without|remove|disable|stop) (?:(?:traffic|cars|packets|network) (?:or|and) )?';
  if (new RegExp(off + '(?:cars|vehicles|traffic)').test(prompt)) town.vehicles = 0;
  else if (/\b(cars?|vehicles?|traffic)\b/.test(prompt.replace(/network traffic/g, '')))
    town.vehicles = Number(
      prompt.match(/(\d+)\s*(?:cars?|vehicles?)\b/)?.[1] ?? (scene.town?.vehicles || 24),
    );
  if (new RegExp(off + '(?:packets|network)').test(prompt)) town.packets = 0;
  else if (/\b(packets?|network)\b/.test(prompt))
    town.packets = Number(prompt.match(/(\d+)\s*packets?\b/)?.[1] ?? (scene.town?.packets || 4));
  if (/\b(close|closed|block (?:the )?crossings|disconnect)\b/.test(prompt))
    town.crossings = 'closed';
  else if (/\b(open|reopen)\b/.test(prompt)) town.crossings = 'open';
  else if (/\bbridge\b/.test(prompt)) town.crossings = 'bridge';
  if (/\bshaded\b/.test(prompt)) edits.wireframe = false;
  else if (!scene.town || /wireframe|lines/.test(prompt)) edits.wireframe = true;
  const time = prompt.match(/(?:at|time)\s*(\d+(?:\.\d+)?)\s*s/);
  if (time) edits.actions = { simulateAt: Number(time[1]) };
  return { ...edits, town };
}
