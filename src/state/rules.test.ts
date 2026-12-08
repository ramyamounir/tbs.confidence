import { describe, expect, it } from 'vitest';
import {
  hasSelected,
  idRule,
  objectsShown,
  onlyObject,
  toggleObjectHidden,
  withOnlyObject,
  withSelected,
} from './rules';
import { createAppStore } from './store';

const objects = ['mug', 'bowl', 'big mug'];

describe('show rule edits', () => {
  it('hides and brings back an object by exact name', () => {
    const hidden = toggleObjectHidden('full>0.1', 'mug', objects);
    expect(hidden).toBe('full>0.1 -object:"mug"');
    expect(objectsShown(hidden, objects)).toEqual([false, true, true]);
    expect(toggleObjectHidden(hidden, 'mug', objects)).toBe('full>0.1');
    // a typed substring term hides both mugs; the chip removes it
    expect(objectsShown('-object:mug', objects)).toEqual([false, true, false]);
    expect(toggleObjectHidden('-object:mug', 'big mug', objects)).toBe('');
  });

  it('reads and writes the one-object term, quoted names included', () => {
    const rule = withOnlyObject('-object:"bowl" topset', 'big mug');
    expect(rule).toBe('object:"big mug" -object:"bowl" topset');
    expect(onlyObject(rule, objects)).toBe('big mug');
    expect(onlyObject('object:mug', objects)).toBeNull(); // two objects match
    expect(withOnlyObject(rule, null)).toBe('-object:"bowl" topset');
  });

  it('adds and removes the selected term, and lists short selections', () => {
    expect(withSelected('topset', true)).toBe('topset selected');
    expect(hasSelected('topset selected')).toBe(true);
    expect(withSelected('selected topset', false)).toBe('topset');
    expect(idRule([3, 17])).toBe('#3,17');
    expect(idRule(Array.from({ length: 21 }, (_, i) => i))).toBe('');
  });
});

describe('store keeps the controls and the rules in step', () => {
  const fresh = () => createAppStore({ getItem: () => null, setItem: () => {} } as never);

  it('One object and the chips write the Show rule', () => {
    const store = fresh();
    const s = () => store.getState();
    s().setView({ show: 'object', object: 'bowl' });
    expect(s().view.query).toBe('object:"bowl"');
    s().toggleObject('mug'); // in One object mode a chip switches the object
    expect(s().view).toMatchObject({ show: 'object', object: 'mug', query: 'object:"mug"' });
    s().setView({ show: 'all' });
    expect(s().view.query).toBe('');
    s().toggleObject('cup');
    expect(s().view.query).toBe('-object:"cup"');
  });

  it('typing over the one-object term leaves One object mode', () => {
    const store = fresh();
    store.getState().setView({ show: 'object', object: 'bowl' });
    store.getState().setView({ query: 'topset' });
    expect(store.getState().view.show).toBe('all');
    store.getState().setView({ show: 'object' });
    store.getState().setView({ query: 'object:"mug" topset' });
    expect(store.getState().view).toMatchObject({ show: 'object', object: 'mug' });
  });

  it('selection by hand lists ids; Show: Selection uses the selected term', () => {
    const store = fresh();
    const s = () => store.getState();
    s().select([5, 2]);
    expect(s().view.selectRule).toBe('#2,5');
    s().setView({ show: 'selection' });
    expect(s().view.query).toBe('selected');
    s().clearSelection();
    expect(s().view).toMatchObject({ show: 'all', query: '', selectRule: '' });
  });

  it('a rule keeps the selection it produced and its text', () => {
    const store = fresh();
    const s = () => store.getState();
    s().setSelectRule('group:"mug symmetric"');
    s().applySelectRule([0, 1, 2]);
    s().select([0, 1, 2], 'replace', 1); // inspector arrows
    expect(s().view.selectRule).toBe('group:"mug symmetric"');
    expect(s().primary).toBe(1);
    s().setSelectRule(' ');
    expect(s().selection).toEqual([]);
  });
});
