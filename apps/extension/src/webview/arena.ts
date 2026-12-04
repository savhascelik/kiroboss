import type { OnlineNotice } from '@kiro-boss/game-engine';
import type { SoundBoard } from '@kiro-boss/renderer';
import type { DuelControl } from './duel-control.js';
import type { DuelHudView } from './duel-hud.js';
import { send } from './host-link.js';
import type { OnlinePanel } from './online-panel.js';
import type { WeaponPick } from './weapon-pick.js';
/** Routes what the OnlineAdapter reports to the panel and the duel control. */
export interface NoticeTargets {
  panel: OnlinePanel;
  duels: DuelControl;
  duelView: DuelHudView;
  sound: SoundBoard;
  pick: WeaponPick;
}
const ERRORS: Record<string, string> = {
  'peer-busy': 'That player is busy.',
  'duel-missing': 'That duel is no longer open.',
  'rate-limited': 'Slow down a little.',
  'room-full': 'Every field is full right now.',
  'score-rejected': 'The arena did not accept the latest score.',
};
export function handleNotice(notice: OnlineNotice, t: NoticeTargets): void {
  switch (notice.kind) {
    case 'welcome':
      return;
    case 'members':
      t.panel.setMembers(notice.members);
      return;
    case 'invite': {
      if (t.duels.active) {
        send({ type: 'arenaSend', message: { t: 'duel.answer', duelId: notice.duelId, accept: false } });
        return;
      }
      t.sound.cue('invite');
      const duelId = notice.duelId;
      const decline = () => send({ type: 'arenaSend', message: { t: 'duel.answer', duelId, accept: false } });
      t.duelView.showInvite(notice.from, (accept) => {
        if (!accept) return decline();
        t.pick.show(`Duel @${notice.from.handle}`, (weapon) => send({ type: 'arenaSend', message: { t: 'duel.answer', duelId, accept: true, weapon } }), decline);
      });
      return;
    }
    case 'sent':
      t.panel.setNote('Duel request sent.');
      return;
    case 'declined':
      t.duelView.hideInvite();
      t.panel.setNote('The duel was declined or expired.');
      return;
    case 'duelStart':
      t.panel.setNote('');
      t.duels.startRemote(notice.start);
      return;
    case 'duelState':
      t.duels.snapshot(notice.duelId, notice.snapshot);
      return;
    case 'duelEnd':
      t.duels.finish(notice.duelId, notice.result);
      return;
    case 'board':
      t.panel.setBoard(notice.entries, notice.you);
      return;
    case 'error':
      t.panel.setNote(ERRORS[notice.reason] ?? `Arena error: ${notice.reason}.`);
      return;
  }
}
