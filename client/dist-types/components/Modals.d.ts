import type { ClientView } from '../useGame.js';
export declare function Countdown({ deadline, now, total }: {
    deadline: number;
    now: number;
    total: number;
}): JSX.Element;
interface ModalProps {
    view: ClientView;
    now: number;
}
/** Picks whichever modal the current state calls for, if any. */
export declare function ActiveModal({ view, now }: ModalProps): JSX.Element | null;
/** Shown to a team with an open debt, wherever it is on the board. */
export declare function DebtBanner({ view, now }: ModalProps): JSX.Element | null;
export {};
//# sourceMappingURL=Modals.d.ts.map