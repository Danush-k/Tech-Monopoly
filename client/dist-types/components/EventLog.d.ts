import type { GameEvent } from '@tm/shared';
import type { ClientView } from '../useGame.js';
/** Turns engine events into one plain sentence each. */
export declare function describeEvent(event: GameEvent, view: ClientView): string | null;
export declare function EventLog({ log, view }: {
    log: GameEvent[];
    view: ClientView;
}): JSX.Element;
//# sourceMappingURL=EventLog.d.ts.map