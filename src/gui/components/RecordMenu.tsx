import { For, onCleanup, onMount, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { OVERRIDES, type Override } from '../../shared/overrides.ts';
import type { Row } from '../../shared/payload.ts';
import { overrideLabel } from '../../shared/view.ts';
import { glyph, MUTED } from '../theme.ts';

interface Props {
  record: Row;
  /** Where the right-click happened, in viewport coordinates. */
  x: number;
  y: number;
  alike: readonly string[];
  onPick: (value: Override) => void;
  onClose: () => void;
}

const EDGE = 8;

/** The right-click menu on a decision: why it was decided, then "From now on" deny / check / allow, the current one checked. */
export function RecordMenu(props: Props) {
  let menu!: HTMLDivElement;
  const left = props.x;
  const top = props.y;

  onMount(() => {
    // Keep the menu inside the window, then put the keyboard focus on the current choice.
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - box.width - EDGE))}px`;
    menu.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - box.height - EDGE))}px`;
    menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();

    const outside = (event: Event) => {
      if (!menu.contains(event.target as Node)) props.onClose();
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        return props.onClose();
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
      const next = items.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1);
      items[(next + items.length) % items.length]?.focus();
      event.preventDefault();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keys, true);
    window.addEventListener('blur', props.onClose);
    window.addEventListener('resize', props.onClose);
    document.addEventListener('scroll', props.onClose, true);
    onCleanup(() => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keys, true);
      window.removeEventListener('blur', props.onClose);
      window.removeEventListener('resize', props.onClose);
      document.removeEventListener('scroll', props.onClose, true);
    });
  });

  return (
    <Portal>
      <div
        ref={menu}
        role="menu"
        class="am-menu"
        style={{
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          'z-index': 9999,
          'min-width': '200px',
          'max-width': '320px',
          padding: '6px',
          'border-radius': '8px',
          background: 'var(--surface-raised-stronger-non-alpha, Canvas)',
          color: 'var(--text-base, CanvasText)',
          'box-shadow': 'var(--shadow-lg-border-base, 0 8px 24px rgba(0,0,0,.35))',
          'font-size': '13px',
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <style>
          {
            '.am-menu button { display: flex; gap: 8px; align-items: center; width: 100%; padding: 4px 8px; border: 0; border-radius: 4px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; } .am-menu button:hover, .am-menu button:focus-visible { background: var(--surface-raised-base-hover, rgba(128,128,128,.2)); outline: none; }'
          }
        </style>
        <div style={{ padding: '4px 8px 6px' }}>
          <div style={{ color: glyph(props.record).color, 'font-weight': 600, 'overflow-wrap': 'anywhere' }}>
            {props.record.status === 'reviewing' ? 'Reviewing…' : props.record.reason || props.record.status}
          </div>
          <div
            style={{ color: MUTED }}
          >{`${props.record.action} · ${props.record.status} · ${props.record.source}`}</div>
        </div>
        <div
          style={{ height: '1px', margin: '2px 0 6px', background: 'var(--border-weak-base, rgba(128,128,128,.25))' }}
        />
        <div style={{ padding: '0 8px 2px', color: MUTED }}>From now on</div>
        <For each={OVERRIDES}>
          {(value) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={props.record.override === value}
              onClick={() => props.onPick(value)}
            >
              <span style={{ width: '1em', 'text-align': 'center' }}>
                <Show when={props.record.override === value}>✓</Show>
              </span>
              {overrideLabel(value, props.record.action, props.alike)}
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}
