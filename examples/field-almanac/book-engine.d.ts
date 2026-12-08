import type { AlmanacData } from './almanac-data.ts';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface AlmanacBookHandle {
  destroy(): void;
  currentSpread(): number;
  goToSpread(spreadIndex: number): void;
  getInteractiveTargets(): {
    coverCenter: ScreenPoint;
    leftPageCenter: ScreenPoint;
    rightPageCenter: ScreenPoint;
    rightPageOuterMargin: ScreenPoint;
    rightPageAction: ScreenPoint;
    finisCloseAction: ScreenPoint;
    ribbons: Record<string, ScreenPoint>;
    tocRows: ScreenPoint[];
  };
}

export function mountAlmanacBook(
  host: HTMLElement,
  options: {
    data: AlmanacData;
    onReady?: () => void;
    onOpenChange?: (isOpen: boolean) => void;
    onSpreadChange?: (spreadIndex: number, label: string) => void;
  },
): AlmanacBookHandle | null;
