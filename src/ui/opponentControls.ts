import type { Color } from '../engine/types';
import { getPref, setPref } from '../storage/progress';

export type BotLevel = 'easy' | 'medium' | 'hard';

export type VsSettings = {
  opponent: 'human' | 'bot';
  /** The colour the person plays when facing the bot. */
  human: Color;
  level: BotLevel;
};

export type OpponentControls = {
  element: HTMLElement;
  read: () => VsSettings;
};

const LEVEL_LABELS: [BotLevel, string][] = [
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
];

const row = (labelText: string, options: readonly (readonly [string, string])[]) => {
  const div = document.createElement('div');
  div.style.marginBottom = '8px';
  const label = document.createElement('label');
  label.style.fontSize = '14px';
  label.textContent = labelText;
  const select = document.createElement('select');
  for (const [value, text] of options) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    select.appendChild(o);
  }
  label.appendChild(select);
  div.appendChild(label);
  return { div, select };
};

/**
 * "Opponent / Play as / Bot level" selectors shared by the game tabs. The
 * choice is remembered per tab under `prefix`; any change calls `onChange`
 * (the tab then starts a new game).
 */
export const createOpponentControls = (
  prefix: string,
  levelDescriptions: Record<BotLevel, string>,
  onChange: () => void,
): OpponentControls => {
  const element = document.createElement('div');
  element.style.marginBottom = '4px';

  const opp = row('Opponent: ', [
    ['human', 'Human (same device)'],
    ['bot', 'Bot'],
  ]);
  const color = row('Play as: ', [
    ['B', 'Black (first)'],
    ['W', 'White (second)'],
  ]);
  const level = row('Bot level: ', LEVEL_LABELS);
  const desc = document.createElement('div');
  desc.style.fontSize = '12px';
  desc.style.color = 'var(--muted)';
  desc.style.marginTop = '4px';
  level.div.appendChild(desc);

  opp.select.value = getPref(`${prefix}.opponent`) === 'bot' ? 'bot' : 'human';
  color.select.value = getPref(`${prefix}.color`) === 'W' ? 'W' : 'B';
  const savedLevel = getPref(`${prefix}.level`);
  level.select.value = LEVEL_LABELS.some(([id]) => id === savedLevel) ? savedLevel! : 'easy';

  const read = (): VsSettings => ({
    opponent: opp.select.value === 'bot' ? 'bot' : 'human',
    human: color.select.value === 'W' ? 'W' : 'B',
    level: level.select.value as BotLevel,
  });

  const sync = () => {
    const s = read();
    color.div.style.display = s.opponent === 'bot' ? '' : 'none';
    level.div.style.display = s.opponent === 'bot' ? '' : 'none';
    desc.textContent = levelDescriptions[s.level];
  };
  sync();

  for (const [sel, key] of [
    [opp.select, 'opponent'],
    [color.select, 'color'],
    [level.select, 'level'],
  ] as const) {
    sel.addEventListener('change', () => {
      setPref(`${prefix}.${key}`, sel.value);
      sync();
      onChange();
    });
  }

  element.append(opp.div, color.div, level.div);
  return { element, read };
};
