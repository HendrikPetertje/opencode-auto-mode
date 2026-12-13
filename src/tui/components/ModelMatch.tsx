import type { App } from '../state.ts';
import { COLOR } from '../theme.ts';

/** Reviews are only priced and cacheable when the reviewer is on the chat model's provider. */
export function ModelMatch(props: { app: App; model: string | null }) {
  const reviewer = () => props.model?.split('/')[0];
  const message = () => {
    const current = props.app.context.ui.model.current();
    if (!props.model)
      return { color: COLOR.love, text: 'No reviewer model: press space on Reviewer model to pick one.' };
    if (!current) return { color: COLOR.muted, text: 'Keep the reviewer on the same provider as your chat model.' };
    if (current.providerID === reviewer()) {
      return {
        color: COLOR.muted,
        text: `Reviewer and chat model (${current.providerID}/${current.modelID}) share a provider: reviews are priced and cached.`,
      };
    }
    return {
      color: COLOR.love,
      text: `Reviewer (${reviewer()}) and chat model (${current.providerID}) should match: on different providers reviews can't be priced or cached. Pick a ${current.providerID} reviewer.`,
    };
  };
  return <text fg={message().color as any}>{message().text}</text>;
}
