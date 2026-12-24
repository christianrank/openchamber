import { afterEach, describe, expect, test } from 'bun:test';

import { setWorkStatusEdgeHost, setWorkStatusHost, useRightSlotStore } from './rightSlot';

// SAFETY: the store only compares hosts by identity and never reads from them.
const node = (): HTMLElement => ({}) as HTMLElement;

afterEach(() => {
  useRightSlotStore.setState({ workStatusHost: null, workStatusAtEdge: false });
});

describe('work status host', () => {
  test('moving to the edge keeps the new host whichever ref React detaches first', () => {
    const frame = node();
    const edge = node();
    setWorkStatusHost(frame);

    setWorkStatusHost(null);
    setWorkStatusEdgeHost(edge);
    expect(useRightSlotStore.getState()).toMatchObject({ workStatusHost: edge, workStatusAtEdge: true });

    setWorkStatusHost(frame);
    setWorkStatusEdgeHost(null);
    expect(useRightSlotStore.getState()).toMatchObject({ workStatusHost: frame, workStatusAtEdge: false });

    setWorkStatusEdgeHost(edge);
    setWorkStatusHost(null);
    expect(useRightSlotStore.getState()).toMatchObject({ workStatusHost: edge, workStatusAtEdge: true });
  });

  test('the layout unmounting clears the host', () => {
    setWorkStatusEdgeHost(node());
    setWorkStatusEdgeHost(null);
    expect(useRightSlotStore.getState().workStatusHost).toBeNull();
  });
});
