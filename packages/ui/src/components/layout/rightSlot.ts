import { create } from 'zustand';
import type { ContextZone } from '@/lib/workspace/zones';


type RightSlotState = {
  workStatusHost: HTMLElement | null;
  workStatusAtEdge: boolean;
  workStatusReserved: boolean;
  workStatusBesidePanel: boolean;
  chatCovered: boolean;
};

export const useRightSlotStore = create<RightSlotState>(() => ({
  workStatusHost: null,
  workStatusAtEdge: false,
  workStatusReserved: false,
  workStatusBesidePanel: false,
  chatCovered: false,
}));

const attachWorkStatusHost = (node: HTMLElement | null, atEdge: boolean): void => {
  const state = useRightSlotStore.getState();
  if (node === null) {
    if (state.workStatusHost !== null && state.workStatusAtEdge === atEdge) useRightSlotStore.setState({ workStatusHost: null });
    return;
  }
  if (state.workStatusHost !== node || state.workStatusAtEdge !== atEdge) {
    useRightSlotStore.setState({ workStatusHost: node, workStatusAtEdge: atEdge });
  }
};

export const setWorkStatusHost = (node: HTMLElement | null): void => attachWorkStatusHost(node, false);

export const setWorkStatusEdgeHost = (node: HTMLElement | null): void => attachWorkStatusHost(node, true);

export const setChatCovered = (covered: boolean): void => {
  if (useRightSlotStore.getState().chatCovered !== covered) useRightSlotStore.setState({ chatCovered: covered });
};

export const isZoneCoveredByPage = (zone: ContextZone, chatCovered: boolean): boolean =>
  zone === 'bottom' && chatCovered;

export const setWorkStatusColumn = (reserved: boolean, besidePanel: boolean): void => {
  const state = useRightSlotStore.getState();
  if (state.workStatusReserved !== reserved || state.workStatusBesidePanel !== besidePanel) {
    useRightSlotStore.setState({ workStatusReserved: reserved, workStatusBesidePanel: besidePanel });
  }
};
