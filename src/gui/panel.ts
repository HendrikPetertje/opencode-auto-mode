import ui from '@opencode/ui';
import { emptyCost, formatUsd } from '../shared/cost.ts';
import { DEFAULT_ALIKE_TOOLS, OVERRIDES } from '../shared/overrides.ts';
import type { Row } from '../shared/payload.ts';
import { shorten } from '../shared/records.ts';
import type { SettingRow } from '../shared/settings.ts';
import { oneOf } from '../shared/values.ts';
import {
  allowHint,
  costDetail,
  filterRecords,
  overrideLabel,
  RECORD_FILTERS,
  type RecordFilter,
  settingText,
  settingValue,
  visibleRecords,
} from '../shared/view.ts';
import { createConfigFile } from './config-file.ts';
import { showRecordMenu } from './record-menu.ts';
import { type App, type Mode, RPC_ID, type SessionRef } from './state.ts';
import { glyph, LOG_PATH, MUTED, overrideTone, TONE } from './theme.ts';

export const PANEL_ID = 'decisions';

/** Seconds away from the top before the back-to-top button shows. */
const TOP_BUTTON_DELAY = 1;

/** What each session's tab shows: the decisions (one call expanded) or the settings. */
interface Screen {
  mode: Mode;
  expanded?: string;
  /** The list is scrolled to its first row (or almost). */
  atTop: boolean;
  /** When it left the top; the back-to-top button waits a second, so a new review pushing the list doesn't flash it. */
  awaySince?: number;
  /** The row the list is told to scroll to; it only acts on a change, so it is cleared again after a moment. */
  scrollTo?: number;
  /** The newest decision seen, to notice a new one. */
  newest?: string;
}

/** The settings texts were written for the terminal's keys ("space: ...", "h/l to change"); a click does it here. */
const plain = (description: string) =>
  description
    .replace(/^space: /i, '')
    .replace(/ space: [^.]*\.$/i, '')
    .replace(/ h\/l to change\.$/, '');

/** The side-panel tab: the decisions (click one to expand its controls) or the settings, and the footer's menus. */
export function createPanel(app: App) {
  const screens: Record<string, Screen> = {};
  const configFile = createConfigFile(app.ctx, RPC_ID);
  let filter: RecordFilter = 'limited';
  const screen = (session: SessionRef) => (screens[session?.id ?? 'home'] ??= { mode: 'decisions', atTop: true });

  const open = (session: SessionRef, recordID?: string, mode: Mode = 'decisions') => {
    const s = screen(session);
    s.mode = mode;
    s.expanded = recordID;
    void app.refresh(session);
    app.redraw();
    if (session) app.ctx.GetService('Layout').OpenPanel(PANEL_ID, { sessionId: session.id });
  };
  const setMode = (session: SessionRef, mode: Mode) => {
    screen(session).mode = mode;
    app.redraw();
  };
  const scrollToTop = (session: SessionRef) => {
    const s = screen(session);
    s.scrollTo = 0;
    app.redraw();
    task.delay(0.3, () => {
      s.scrollTo = undefined;
      app.redraw();
    });
  };
  const onScroll = (session: SessionRef, y: number) => {
    const s = screen(session);
    const atTop = y < 8;
    if (atTop === s.atTop) return;
    s.atTop = atTop;
    s.awaySince = atTop ? undefined : Date.now();
    if (!atTop) task.delay(TOP_BUTTON_DELAY + 0.05, () => !s.atTop && app.redraw());
    app.redraw();
  };
  const showTop = (s: Screen) => !s.atTop && Date.now() - (s.awaySince ?? Date.now()) >= TOP_BUTTON_DELAY * 1000;
  const toggleExpanded = (session: SessionRef, id: string) => {
    const s = screen(session);
    s.expanded = s.expanded === id ? undefined : id;
    app.redraw();
  };

  const menu = async (anchorKey: string, items: MenuEntry[]) =>
    app.ctx.GetService('Menu').OpenAsync({ anchorKey, side: 'top', align: 'end', items });

  const filterMenu = async () => {
    const picked = await menu(
      'am-filter',
      RECORD_FILTERS.map((f) => ({ id: f.id, title: f.label, checked: f.id === filter })),
    );
    if (oneOf(['limited', 'decided', 'all'] as const, picked)) {
      filter = picked;
      app.redraw();
    }
  };
  const vigilanceMenu = async (session: SessionRef) => {
    const guard = app.state(session)?.guard ?? 0;
    const picked = await menu('am-shield', [
      {
        id: 'guard-off',
        title: guard > 0 ? `End vigilance mode (${guard} reviews left)` : 'Vigilance mode is off',
        enabled: guard > 0,
      },
    ]);
    if (picked === 'guard-off') await app.call('setSetting', session, { key: 'resetGuard' });
  };
  const yoloMenu = async (session: SessionRef) => {
    const yolo = app.state(session)?.yoloEdits ?? false;
    const picked = await menu('am-yolo', [{ id: 'yolo', title: 'Edit mode yolo (allow file edits)', checked: yolo }]);
    if (picked === 'yolo') await app.call('setGlobal', session, { yoloEdits: !yolo });
  };

  const activate = (session: SessionRef, key: string) => {
    if (key === 'model') void app.pickModel(session);
    else if (key === 'resetGuard') void app.call('setSetting', session, { key });
    else if (key === 'openLogs') {
      app.ctx.GetService('System').CopyText(LOG_PATH);
      app.toast('Auto mode', `Copied ${LOG_PATH}`);
    } else void app.call('setSetting', session, { key, input: 'toggle' });
  };

  /** The line under a screen's title: the reviewer model (or why it is off), guard, and what the reviews cost. */
  const header = (title: string, session: SessionRef) => {
    const s = app.state(session);
    const guard = (s?.guard ?? 0) > 0 && (s?.enabled ?? false);
    const description = `${s?.enabled ? (s?.model ?? 'no reviewer model') : "off: OpenCode's own rules apply"}${
      guard ? ` · on guard · ${s?.guard ?? 0} reviews left` : ''
    } · ${costDetail(s?.cost)}`;
    return ui.col({ px: 8, pt: 6, gap: 2 }, [
      ui.text(title, { weight: 'bold', size: 18 }),
      ui.text(description, { color: MUTED, size: 12, wrap: true }),
    ]);
  };

  const decisionRow = (
    session: SessionRef,
    r: Row,
    index: number,
    on: boolean,
    expanded: boolean,
    alike: readonly string[],
    jump: (id: string) => void,
  ) => {
    const g = glyph(r);
    const head = ui.frame(
      {
        direction: 'row',
        key: `head-${r.id}`,
        px: 8,
        py: 6,
        gap: 6,
        hover: 'surface-hover',
        onPress: () => toggleExpanded(session, r.id),
        onContextMenu: (event) => void showRecordMenu(app, session, r, alike, event),
      },
      [
        ui.text(g.text, { color: on ? g.color : MUTED }),
        ui.text(shorten(r, 80), {
          color: overrideTone(r.override, expanded ? 'text-strong' : MUTED),
          truncate: true,
          noWrap: true,
          grow: 1,
          shrink: true,
        }),
      ],
    );
    const line: UiFrameProps = { border: 'border-weak', borderSides: [index === 0 ? 0 : 1, 0, 0, 0] };
    if (!expanded) return ui.frame({ direction: 'col', key: r.id, ...line }, [head]);

    const origin = r.allowedBy;
    return ui.frame({ direction: 'col', key: r.id, fill: 'surface-1', pb: 8, ...line }, [
      head,
      ui.col({ w: 'full', px: 8, pl: 26, gap: 6 }, [
        ui.text(r.status === 'reviewing' ? 'Reviewing…' : r.reason || r.status, {
          color: g.color,
          weight: 'semibold',
          wrap: true,
          w: 'full',
        }),
        ui.text(`${r.action} · ${r.status} · ${r.source} · ${new Date(r.at).toLocaleTimeString()}`, {
          color: MUTED,
          size: 12,
          wrap: true,
          w: 'full',
        }),
        ui.col({ w: 'full', maxH: 160, scrollY: true }, [
          ui.text(r.subject, { mono: true, selectable: true, wrap: true, size: 12, w: 'full' }),
        ]),
        ...(origin
          ? [
              ui.frame({ direction: 'row', hover: 'surface-hover', onPress: () => jump(r.id) }, [
                ui.text(`allowed by: ${shorten(origin, 50)}`, { color: TONE.allow, size: 12, wrap: true, w: 'full' }),
              ]),
            ]
          : []),
        ui.text('From now on:', { color: MUTED, size: 12 }),
        ui.row({ gap: 6, wrap: true }, [
          ...OVERRIDES.map((value) =>
            ui.button({
              key: `override-${r.id}-${value}`,
              text: overrideLabel(value, r.action, alike),
              size: 'small',
              variant: r.override === value ? 'contrast' : 'ghost',
              onPress: () => void app.call('setOverride', session, { recordID: r.id, value }),
            }),
          ),
        ]),
        ui.text(allowHint(r.action, alike), { color: MUTED, size: 12, wrap: true, w: 'full' }),
      ]),
    ]);
  };

  const decisions = (session: SessionRef) => {
    const state = app.state(session);
    const on = state?.enabled ?? false;
    const alike = state?.alikeTools ?? DEFAULT_ALIKE_TOOLS;
    const all = visibleRecords(state);
    const rows = filterRecords(all, filter);
    const expandedId = screen(session).expanded;
    const empty =
      all.length === 0
        ? 'no tool calls yet'
        : filter === 'decided'
          ? 'Nothing approved or rejected this session.'
          : 'Nothing to show.';
    const s = screen(session);
    const newest = rows[0]?.id;
    if (newest !== s.newest) {
      const fresh = s.newest !== undefined && s.atTop;
      s.newest = newest;
      if (fresh) task.defer(() => scrollToTop(session));
    }
    const table =
      rows.length === 0
        ? ui.col({ px: 8, py: 8 }, [ui.text(empty, { color: MUTED })])
        : ui.virtualList({
            grow: 1,
            minH: 0,
            count: rows.length,
            estimatedRowHeight: 32,
            version: `${app.version()}:${expandedId}:${filter}`,
            scrollToIndex: s.scrollTo,
            onScroll: (event) => onScroll(session, event.y ?? 0),
            rowKey: (i) => rows[i].id,
            renderRow: (i) =>
              decisionRow(session, rows[i], i, on, rows[i].id === expandedId, alike, (id) => {
                // The origin is the newest row with the same command; jump to it and expand it.
                const origin = rows[i].allowedBy;
                const target = origin && all.find((r) => r.action === origin.action && r.subject === origin.subject);
                toggleExpanded(session, target ? target.id : id);
              }),
          });
    // The header stays; only the table scrolls (the virtual list is its own scroll).
    return ui.col({ grow: 1, minH: 0 }, [
      header('Reviews', session),
      ui.col({ grow: 1, minH: 0, px: 8, py: 8 }, [
        ui.frame({ direction: 'col', grow: 1, minH: 0, border: 'border-weak', radius: 6, clip: true }, [
          table,
          ...(!showTop(s) || rows.length === 0
            ? []
            : [
                ui.button({
                  key: 'am-top',
                  pin: { top: 8, right: 16 },
                  icon: 'arrow-up',
                  text: 'Back to top',
                  size: 'small',
                  variant: 'contrast',
                  help: 'Back to the newest',
                  onPress: () => scrollToTop(session),
                }),
              ]),
        ]),
      ]),
    ]);
  };

  const settings = (session: SessionRef) => {
    const s = app.state(session);

    /** The value at the end of a row; the whole row is the button, except the message count's minus and plus. */
    const control = (setting: SettingRow): UiNode => {
      const key = setting.key;
      const value = settingValue(s, setting);
      if (key === 'messages') {
        const step = (input: 'left' | 'right') => () => void app.call('setSetting', session, { key, input });
        return ui.row({ gap: 4, align: 'center' }, [
          ui.iconButton({
            key: 'messages-minus',
            icon: 'minus',
            label: 'Fewer messages',
            size: 'small',
            onPress: step('left'),
          }),
          ui.text(String(value), { weight: 'semibold', w: 24, textAlign: 'center' }),
          ui.iconButton({
            key: 'messages-plus',
            icon: 'plus',
            label: 'More messages',
            size: 'small',
            onPress: step('right'),
          }),
        ]);
      }
      const guardLeft = s?.guard ?? 0;
      const text =
        typeof value === 'boolean'
          ? value
            ? 'ON'
            : 'OFF'
          : key === 'resetGuard'
            ? guardLeft > 0
              ? `RESET (${guardLeft} left)`
              : 'OFF'
            : key === 'openLogs'
              ? 'COPY PATH'
              : settingText(s, setting, '');
      return ui.text(text, {
        weight: 'semibold',
        noWrap: true,
        color: value === true ? TONE.allow : value === false ? MUTED : 'text-base',
      });
    };

    const rows = s?.rows ?? [];
    const card = ui.frame(
      { direction: 'col', border: 'border-weak', radius: 6, clip: true },
      rows.map((setting, i) =>
        ui.frame(
          {
            direction: 'row',
            key: `setting-${setting.key}`,
            px: 8,
            py: 4,
            gap: 8,
            align: 'center',
            hover: setting.key === 'messages' ? undefined : 'surface-hover',
            border: 'border-weak',
            borderSides: [i === 0 ? 0 : 1, 0, 0, 0],
            onPress: setting.key === 'messages' ? undefined : () => activate(session, setting.key),
          },
          [
            ui.col({ grow: 1, shrink: true, minW: 0 }, [
              ui.text(setting.label),
              ui.text(plain(setting.description), { color: MUTED, size: 12, wrap: true }),
            ]),
            control(setting),
          ],
        ),
      ),
    );

    return ui.col({ grow: 1, minH: 0 }, [
      header('Settings', session),
      ui.col({ grow: 1, minH: 0, scrollY: true, px: 8, py: 8, gap: 6 }, [
        card,
        ...(s?.problem ? [ui.text(s.problem, { color: TONE.deny })] : []),
        ui.text('Settings are remembered for this project.', { color: MUTED, size: 12 }),
        ui.row({ align: 'center' }, [
          ui.button({
            key: 'am-config',
            icon: 'edit',
            text: 'opencode.jsonc',
            size: 'small',
            variant: 'ghost',
            help: 'Open opencode.jsonc, where the plugin options are',
            onPress: () => void configFile.open(session),
          }),
        ]),
      ]),
    ]);
  };

  const footer = (session: SessionRef, mode: Mode) => {
    const state = app.state(session);
    const on = state?.enabled ?? false;
    const reviewing = state?.records?.some((r) => r.status === 'reviewing') ?? false;
    const guard = on ? (state?.guard ?? 0) : 0;
    const yolo = state?.yoloEdits ?? false;
    const inSettings = mode === 'settings';
    const stateTip = on ? (guard > 0 ? `Auto mode on guard · ${guard} reviews left` : 'Auto mode on') : 'Auto mode off';
    return ui.frame(
      { direction: 'row', px: 8, py: 6, gap: 4, align: 'center', border: 'border-weak', borderSides: [1, 0, 0, 0] },
      [
        ui.spacer({ grow: 1 }),
        ui.text(formatUsd(state?.cost ?? emptyCost()), { color: MUTED, noWrap: true, mr: 4 }),
        ui.iconButton({
          key: 'am-shield',
          icon: 'shield',
          label: 'Vigilance mode',
          help: stateTip,
          color: !on ? MUTED : guard > 0 ? TONE.ask : undefined,
          menuTrigger: true,
          onPress: () => void vigilanceMenu(session),
        }),
        ...(reviewing ? [ui.loader({ size: 14 })] : []),
        ui.iconButton({
          key: 'am-yolo',
          icon: 'pencil-line',
          label: 'Edit mode yolo',
          help: yolo ? 'File yolo is on' : 'File yolo is off',
          color: yolo ? undefined : MUTED,
          menuTrigger: true,
          onPress: () => void yoloMenu(session),
        }),
        ui.iconButton({
          key: 'am-filter',
          icon: 'filter',
          label: 'Filter',
          help: 'Filter decisions',
          disabled: inSettings,
          pressed: filter !== 'limited',
          menuTrigger: true,
          onPress: () => void filterMenu(),
        }),
        ui.iconButton({
          key: 'am-settings',
          icon: inSettings ? 'arrow-left' : 'settings-gear',
          label: inSettings ? 'Back to decisions' : 'Settings',
          help: inSettings ? 'Back to decisions' : 'Settings',
          onPress: () => setMode(session, inSettings ? 'decisions' : 'settings'),
        }),
        ui.button({
          text: on ? 'ON' : 'OFF',
          size: 'small',
          variant: on ? 'contrast' : 'ghost',
          onPress: () => void app.call('setGlobal', session, { enabled: !on }),
        }),
      ],
    );
  };

  const render = (view: View, props: PanelProps) => {
    const session: SessionRef = { id: props.sessionId, directory: props.directory };
    app.ensure(session);
    return view.Memo(
      'panel',
      `${app.version()}:${screen(session).mode}:${screen(session).expanded}:${filter}:${showTop(screen(session))}:${screen(session).scrollTo}`,
      () => {
        const mode = screen(session).mode;
        return ui.col({ w: 'full', h: 'full', minH: 0 }, [
          mode === 'settings' ? settings(session) : decisions(session),
          footer(session, mode),
        ]);
      },
    );
  };

  return { open, render };
}
