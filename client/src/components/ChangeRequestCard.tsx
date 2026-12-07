import { CHANGE_REQUEST_MAX_MARKS, STAGE_MINUTES } from '@tm/shared';
import type { ClientView } from '../useGame.js';

/**
 * The client's change request, revealed when the board game ends. Shown in
 * the board centre for teams and full size on the projector.
 */
export function ChangeRequestCard({ view, projector = false }: { view: ClientView; projector?: boolean }): JSX.Element | null {
  const text = view.room.changeRequest;
  if (view.room.stage !== 'CHANGE' || !text) return null;
  return (
    <div className={`change-card${projector ? ' projector' : ''}`} role="status">
      <span className="change-card-label">Board game over &middot; new client request</span>
      <p className="change-card-text">&ldquo;{text}&rdquo;</p>
      <span className="change-card-meta">
        {STAGE_MINUTES.CHANGE} minutes &middot; up to {CHANGE_REQUEST_MAX_MARKS} build marks
        {projector ? '' : ' · submit it in the Build tab'}
      </span>
    </div>
  );
}
