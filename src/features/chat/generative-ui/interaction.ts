import type { InteractionEvent } from './types';

/**
 * The single seam between rendered UI and transport. The current adapter is local-only
 * so the existing chat SSE contract remains unchanged; replace it with a Python/ADK
 * adapter when the backend accepts `InteractionEvent`.
 */
export type InteractionAdapter = { dispatch: (event: InteractionEvent) => Promise<void> | void };

export const localInteractionAdapter: InteractionAdapter = {
  dispatch(event) {
    window.dispatchEvent(new CustomEvent<InteractionEvent>('tbot:ui-interaction', { detail: event }));
  },
};

export async function dispatchInteraction(event: InteractionEvent, adapter: InteractionAdapter = localInteractionAdapter) {
  await adapter.dispatch(event);
}
