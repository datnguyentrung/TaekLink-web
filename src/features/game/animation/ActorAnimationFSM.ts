export type FsmState =
  | 'IDLE'
  | 'READY'
  | 'APPROACH'
  | 'ATTACK'
  | 'CAST'
  | 'GUARD'
  | 'DODGE'
  | 'HIT_REACTION'
  | 'RETURN'
  | 'STUN'
  | 'KNOCKOUT'
  | 'VICTORY';

const PRIORITY: Record<FsmState, number> = {
  KNOCKOUT: 100,
  VICTORY: 90,
  HIT_REACTION: 80,
  DODGE: 80,
  ATTACK: 60,
  CAST: 60,
  APPROACH: 60,
  RETURN: 60,
  GUARD: 50,
  STUN: 40,
  READY: 30,
  IDLE: 20,
};

/**
 * Per-actor Animation FSM (GDD D16).
 * Knockout (priority 100) cannot be overridden except by explicit snapshot reset.
 */
export class ActorAnimationFSM {
  private state: FsmState = 'IDLE';
  private isKo = false;

  getState(): FsmState {
    return this.state;
  }

  getPriority(): number {
    return PRIORITY[this.state];
  }

  resetFromSnapshot(alive: boolean, stunned: boolean): FsmState {
    this.isKo = !alive;
    if (!alive) {
      this.state = 'KNOCKOUT';
    } else if (stunned) {
      this.state = 'STUN';
    } else {
      this.state = 'IDLE';
    }
    return this.state;
  }

  transition(next: FsmState): boolean {
    if (this.isKo && next !== 'KNOCKOUT') return false;
    if (next === 'KNOCKOUT') {
      this.isKo = true;
      this.state = 'KNOCKOUT';
      return true;
    }
    const curP = PRIORITY[this.state];
    const nextP = PRIORITY[next];
    if (nextP >= curP || this.state === 'IDLE' || this.state === 'READY') {
      this.state = next;
      return true;
    }
    return false;
  }

  completeAction(stunned: boolean): void {
    if (this.isKo) {
      this.state = 'KNOCKOUT';
      return;
    }
    this.state = stunned ? 'STUN' : 'IDLE';
  }
}
