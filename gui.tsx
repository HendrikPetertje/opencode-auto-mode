/**
 * Auto mode desktop part: a side-panel tab with the latest decisions, a strip
 * at the bottom of the window, and a dialog with the same controls as the TUI
 * modal. Talks to the server only through the RPC in src/rpc.ts.
 */
import { createEffect, createSignal, For, on as track, onCleanup, Show } from "solid-js";
import { Command, MenuItem, Panel, Plugin, Slot, TitlebarItem, type MountedSession, type PanelTab } from "@opencode/plugin/gui";
import { cachedShare, emptyCost, formatUsd, type CostTotal } from "./src/cost.ts";
import { cycle, DEFAULT_ALIKE_TOOLS, isAlikeTool, OVERRIDES, type AlikeEntry, type Override } from "./src/overrides.ts";
import { shorten, type CallRecord } from "./src/records.ts";
import { AutoMode } from "./src/rpc.ts";
import type { ProjectSettings, SettingRow } from "./src/settings.ts";
import { installLeader } from "./gui/leader.ts";
import shield from "./gui/icons/shield.svg?raw";

interface Payload {
  enabled: boolean;
  yoloEdits: boolean;
  readOnly?: boolean;
  settings: ProjectSettings;
  rows: SettingRow[];
  problem: string | null;
  model: string | null;
  rootID: string;
  records: (CallRecord & { override: Override; allowOrigin?: boolean })[];
  alikeTools?: string[];
  cost: CostTotal;
  guard: number;
}

const GLYPH: Record<string, string> = { reviewing: "◌", running: "·", allow: "✓", deny: "✗", ask: "?" };
const TONE: Record<string, string> = {
  reviewing: "var(--icon-warning-base, #f6c177)",
  allow: "var(--icon-success-base, #9ccfd8)",
  deny: "var(--icon-critical-base, #eb6f92)",
  ask: "var(--icon-warning-base, #f6c177)",
};
const MUTED = "var(--text-weak, #6e6a86)";
const glyph = (r: CallRecord) => ({ text: GLYPH[r.status] ?? "·", color: TONE[r.status] ?? MUTED });

const visible = (p: Payload | undefined) =>
  (p?.records ?? []).filter((r) => !(p!.yoloEdits && r.edit && r.source === "yolo")).slice().reverse();

function costDetail(cost: CostTotal | undefined) {
  const total = cost ?? emptyCost();
  const share = cachedShare(total);
  const parts = [formatUsd(total), `${total.reviews} review${total.reviews === 1 ? "" : "s"}`];
  if (share !== undefined) parts.push(`${Math.round(share * 100)}% cached`);
  if (total.unpriced > 0) parts.push(`${total.unpriced} unpriced`);
  return parts.join(" · ");
}

const overrideLabel = (v: Override, action: string, alike: readonly string[]) =>
  v === "allow" ? (isAlikeTool(action, alike) ? "allow alike" : "allow tool") : v;

export default Plugin.define({
  icons: { shield },
  setup(ctx) {
    const [store, update] = ctx.storage.memory("auto-mode", { initial: { states: {} as Record<string, Payload> } });
    const rpc = () => ctx.client.rpc(AutoMode) as any;
    const key = (s: MountedSession | undefined) => s?.id ?? "home";

    const apply = (id: string | undefined, payload: any) => {
      if (payload && typeof payload === "object") update((d) => void (d.states[id ?? "home"] = payload as Payload));
    };
    const refresh = async (session: MountedSession | undefined) => {
      try {
        apply(session?.id, await rpc().state({ sessionID: session?.id, directory: session?.directory }));
      } catch {
        // The server registers its RPC a moment after start; the next `changed` event retries.
      }
    };
    const call = async (method: string, session: MountedSession | undefined, input: Record<string, unknown>) => {
      try {
        apply(session?.id, await rpc()[method]({ sessionID: session?.id, directory: session?.directory, ...input }));
      } catch (error) {
        ctx.toast.show?.({ title: "Auto mode", description: String((error as Error)?.message ?? error) } as any);
      }
    };

    let stop: (() => void) | undefined;
    const subscribe = () => {
      try {
        stop?.();
        stop = rpc().events.on("changed", () => {
          void refresh(ctx.sessions.current());
          for (const id of Object.keys(store.states)) if (id !== ctx.sessions.current()?.id && id !== "home") void refresh(ctx.sessions.list().find((s) => s.id === id) as any);
        });
      } catch {}
    };
    subscribe();
    void refresh(ctx.sessions.current());

    // ----------------------------------------------------------------- dialog

    const pickModel = async (session: MountedSession | undefined) => {
      let models: any[] = [];
      try {
        const res: any = await (ctx.client as any).model.list({ location: session ? { directory: session.directory } : undefined });
        models = res?.data ?? res ?? [];
      } catch {}
      const value = await ctx.dialogs.select<string>({
        title: "Auto mode reviewer model",
        placeholder: "Search models",
        current: store.states[key(session)]?.settings.model,
        options: models
          .filter((m) => !m.type || m.type === "chat" || m.type === "language")
          .map((m) => ({ title: m.name ?? m.modelID, value: `${m.providerID}/${m.modelID}`, description: `${m.providerID}/${m.modelID}`, group: m.providerID })),
      });
      if (value) await call("setSetting", session, { key: "model", value });
      openModal(session, undefined, "settings");
    };

    const Modal = (props: { session: MountedSession | undefined; recordID?: string; view: "decisions" | "settings"; close: () => void }) => {
      const ui = ctx.ui;
      const state = () => store.states[key(props.session)];
      const [view, setView] = createSignal(props.view);
      const [allowedOnly, setAllowedOnly] = createSignal(false);
      const [selectedId, setSelectedId] = createSignal<string | undefined>(props.recordID);
      const [selectedIndex, setSelectedIndex] = createSignal(0);
      const [row, setRow] = createSignal(0);

      const list = () => {
        const all = visible(state());
        if (!allowedOnly()) return all;
        const seen = new Set<string>();
        return all.filter((r) => {
          const id = `${r.action}\u0000${r.subject}`;
          if (!r.allowOrigin || r.override !== "allow" || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
      };
      const selected = () => {
        const id = selectedId();
        const found = id === undefined ? -1 : list().findIndex((r) => r.id === id);
        return found === -1 ? selectedIndex() : found;
      };
      const record = () => list()[Math.min(selected(), Math.max(0, list().length - 1))];
      const select = (i: number) => {
        setSelectedIndex(i);
        setSelectedId(list()[i]?.id);
      };
      const alike = () => state()?.alikeTools ?? DEFAULT_ALIKE_TOOLS;
      const on = () => state()?.enabled ?? false;

      const move = (d: number) => {
        if (view() === "settings") return setRow(Math.max(0, Math.min((state()?.rows.length ?? 1) - 1, row() + d)));
        select(Math.max(0, Math.min(list().length - 1, selected() + d)));
      };
      const sideways = (step: -1 | 1) => {
        if (view() === "settings") {
          const s = state()?.rows[row()];
          if (s && s.key !== "model" && s.key !== "resetGuard" && s.key !== "openLogs")
            void call("setSetting", props.session, { key: s.key, input: step < 0 ? "left" : "right" });
          return;
        }
        const r = record();
        if (r) void call("setOverride", props.session, { recordID: r.id, value: cycle(r.override, step) });
      };
      const activate = (i: number) => {
        const s = state()?.rows[i];
        if (!s) return;
        setRow(i);
        if (s.key === "model") {
          props.close();
          void pickModel(props.session);
        } else if (s.key === "resetGuard") void call("setSetting", props.session, { key: "resetGuard" });
        else if (s.key === "openLogs") void ctx.system.copy(state()?.rows.length ? "~/.local/state/opencode-auto-mode" : "");
        else void call("setSetting", props.session, { key: s.key, input: "toggle" });
      };
      const toggleAllowed = () => {
        setView("decisions");
        setAllowedOnly((v) => !v);
        setSelectedId(undefined);
        setSelectedIndex(0);
      };
      const jumpTo = (o: { action: string; subject: string }) => {
        setAllowedOnly(false);
        const i = list().findIndex((r) => r.action === o.action && r.subject === o.subject);
        if (i !== -1) select(i);
      };
      const toggleEnabled = () => void call("setGlobal", props.session, { enabled: !on() });
      const toggleYolo = () => void call("setGlobal", props.session, { yoloEdits: !state()?.yoloEdits });

      const onKey = (e: KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.altKey) {
          if (e.ctrlKey && e.key === "d") move(10);
          else if (e.ctrlKey && e.key === "u") move(-10);
          else return;
          return e.preventDefault();
        }
        const settings = view() === "settings";
        const k = e.key;
        if (k === "j" || k === "ArrowDown") move(1);
        else if (k === "k" || k === "ArrowUp") move(-1);
        else if (k === "g" || k === "Home") move(-100000);
        else if (k === "G" || k === "End") move(100000);
        else if (k === "h" || k === "ArrowLeft") sideways(-1);
        else if (k === "l" || k === "ArrowRight") sideways(1);
        else if (k === " " || k === "Enter") {
          if (!settings) return;
          activate(row());
        } else if (k === "c") setView((v) => (v === "settings" ? "decisions" : "settings"));
        else if (k === "y") toggleYolo();
        else if (k === "-") toggleEnabled();
        else if (k === "a" && !settings) toggleAllowed();
        else if (k === "o" && !settings && record()?.allowedBy) jumpTo(record()!.allowedBy!);
        else return;
        e.preventDefault();
      };

      // On the document, so keys keep working after a click on a footer button or the menu moved focus away.
      const onDocKey = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('input, textarea, select, [role="menu"], [role="listbox"], [contenteditable="true"]')) return;
        onKey(e);
      };
      document.addEventListener("keydown", onDocKey);
      onCleanup(() => document.removeEventListener("keydown", onDocKey));

      const muted = { color: MUTED } as const;
      const Decisions = () => (
        <div style={{ display: "flex", gap: "16px", height: "clamp(220px, calc(100vh - 620px), 520px)", "min-height": "0" }}>
          <div style={{ width: "40%", "overflow-y": "auto", "flex-shrink": 0 }}>
            <For each={list()}>
              {(r, i) => (
                <div
                  onClick={() => select(i())}
                  style={{ cursor: "pointer", padding: "2px 4px", "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis", background: i() === selected() ? "var(--surface-raised-base-hover, rgba(128,128,128,.2))" : "none" }}
                >
                  <span style={{ color: glyph(r).color }}>{glyph(r).text} </span>
                  <span style={{ color: r.override === "deny" ? TONE.deny : r.override === "allow" ? TONE.allow : undefined }}>{shorten(r, 44)}</span>
                </div>
              )}
            </For>
            <Show when={allowedOnly()}><div style={{ color: TONE.allow, "font-weight": 600 }}>Allowed calls only (a)</div></Show>
            <Show when={list().length === 0}>
              <div style={muted}>{allowedOnly() ? "Nothing allowed this session." : "No tool calls in this session yet."}</div>
            </Show>
          </div>
          <div style={{ flex: 1, display: "flex", "flex-direction": "column", "min-width": "0" }}>
            <Show when={record()} keyed fallback={<div style={muted}>Nothing selected.</div>}>
              {(r) => (
                <>
                  <div style={{ color: glyph(r).color, "font-weight": 600 }}>{r.status === "reviewing" ? "Reviewing…" : r.reason || r.status}</div>
                  <div style={muted}>{`${r.action} · ${r.status} · ${r.source} · ${new Date(r.at).toLocaleTimeString()}`}</div>
                  <pre style={{ flex: 1, "min-height": "0", "overflow-y": "auto", "white-space": "pre-wrap", "word-break": "break-all", margin: "8px 0" }}>{r.subject}</pre>
                  {Controls(r)}
                </>
              )}
            </Show>
          </div>
        </div>
      );

      const Controls = (r: NonNullable<ReturnType<typeof record>>) => (
        <div style={{ display: "flex", "flex-direction": "column", gap: "6px", "flex-shrink": 0 }}>
                  <Show when={r.allowedBy}>
                    <div style={{ color: TONE.allow, cursor: "pointer" }} onClick={() => jumpTo(r.allowedBy!)}>
                      {`allowed by: ${shorten(r.allowedBy!, 50)} (o / click to open)`}
                    </div>
                  </Show>
                  <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
                    <span style={muted}>From now on:</span>
                    <For each={OVERRIDES}>
                      {(v) => (
                        <ui.Button size="small" variant={r.override === v ? "contrast" : "ghost"} onClick={() => void call("setOverride", props.session, { recordID: r.id, value: v })}>
                          {overrideLabel(v, r.action, alike())}
                        </ui.Button>
                      )}
                    </For>
                  </div>
                  <div style={muted}>
                    {isAlikeTool(r.action, alike())
                      ? "allow alike: the reviewer allows later calls with the same kind of goal, this session"
                      : `allow tool: every ${r.action} call is allowed, whatever its input, this session`}
                  </div>
        </div>
      );

      const Settings = () => (
        <div style={{ height: "clamp(220px, calc(100vh - 620px), 520px)", "overflow-y": "auto" }}>
          <For each={state()?.rows ?? []}>
            {(s, i) => {
              const value = () => (s.key === "resetGuard" || s.key === "openLogs" ? undefined : (state()!.settings as any)[s.key]);
              const text = () => {
                if (s.key === "resetGuard") return (state()?.guard ?? 0) > 0 ? `on guard · ${state()!.guard} reviews left` : "off";
                if (s.key === "openLogs") return "~/.local/state/opencode-auto-mode (click to copy path)";
                return typeof value() === "boolean" ? (value() ? "on" : "off") : String(value() || "not set");
              };
              return (
                <div
                  onClick={() => activate(i())}
                  style={{ display: "flex", gap: "12px", padding: "4px", cursor: "pointer", background: i() === row() ? "var(--surface-raised-base-hover, rgba(128,128,128,.2))" : "none" }}
                >
                  <span style={{ width: "180px" }}>{s.label}</span>
                  <span style={{ "font-weight": 600, color: value() === true ? TONE.allow : value() === false ? MUTED : undefined }}>{text()}</span>
                </div>
              );
            }}
          </For>
          <div style={{ ...muted, margin: "12px 0" }}>{state()?.rows[row()]?.description ?? ""}</div>
          <Show when={state()?.problem}><div style={{ color: TONE.deny }}>{state()!.problem}</div></Show>
          <div style={muted}>Settings are remembered for this project.</div>
        </div>
      );

      return (
        <ui.Dialog
          size="x-large"
          title={`Auto mode${view() === "settings" ? " · settings" : ""}`}
          description={`${on() ? state()?.model ?? "no reviewer model" : "off: OpenCode's own rules apply"}${(state()?.guard ?? 0) > 0 && on() ? ` · on guard · ${state()!.guard} reviews left` : ""} · ${costDetail(state()?.cost)}`}
          footer={
            <div style={{ display: "flex", "flex-direction": "column", gap: "8px", width: "100%" }}>
              <div style={{ display: "flex", gap: "8px", "justify-content": "flex-end", "align-items": "center" }}>
              <ui.Menu
                label="more"
                trigger="button"
                icon="menu"
                placement="top-end"
                items={[
                  { label: "Close", keys: ["esc"], onSelect: () => props.close() },
                  { label: "Filter allowed only", keys: ["a"], onSelect: toggleAllowed },
                  { label: "Open origin of an allow", keys: ["o"], disabled: !record()?.allowedBy, onSelect: () => record()?.allowedBy && jumpTo(record()!.allowedBy!) },
                  { label: "Config", keys: ["c"], onSelect: () => setView((v) => (v === "settings" ? "decisions" : "settings")) },
                  { label: "File yolo", keys: ["y"], onSelect: toggleYolo },
                  { label: "Auto mode on/off", keys: ["-"], onSelect: toggleEnabled },
                  { type: "separator" },
                  { label: "Move down / up", keys: ["j", "k"], disabled: true, onSelect: () => {} },
                  { label: "Top / bottom", keys: ["g", "G"], disabled: true, onSelect: () => {} },
                  { label: "Page down / up", keys: ["ctrl", "d", "u"], disabled: true, onSelect: () => {} },
                  { label: "Change mode / value", keys: ["h", "l"], disabled: true, onSelect: () => {} },
                  { label: "Select in settings", keys: ["space", "enter"], disabled: true, onSelect: () => {} },
                ]}
              />
              <ui.Button variant={on() ? "contrast" : "ghost"} size="normal" onClick={toggleEnabled}>{`${on() ? "ON" : "OFF"} (-)`}</ui.Button>
              </div>
            </div>
          }
        >
          <div style={{ outline: "none", overflow: "hidden" }}>
            {view() === "settings" ? <Settings /> : <Decisions />}
          </div>
        </ui.Dialog>
      );
    };

    const openModal = (session: MountedSession | undefined, recordID?: string, view: "decisions" | "settings" = "decisions") => {
      void refresh(session);
      ctx.dialogs.open((dialog) => <Modal session={session} recordID={recordID} view={view} close={dialog.close} />);
    };

    // ------------------------------------------------------------- compact view

    const Compact = (props: { session: MountedSession | undefined }) => {
      const ui = ctx.ui;
      createEffect(track(() => props.session?.id, () => void refresh(props.session)));
      const state = () => store.states[key(props.session)];
      const on = () => state()?.enabled ?? false;
      const rows = () => visible(state());
      const reviewing = () => state()?.records?.some((r) => r.status === "reviewing") ?? false;
      return (
        <div style={{ display: "flex", "flex-direction": "column", height: "100%", "min-height": "0" }}>
          <div style={{ flex: 1, "min-height": "0", "overflow-y": "auto", padding: "0 12px" }}>
            <For each={rows()}>
              {(r) => (
                <div
                  style={{ cursor: "pointer", "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis", padding: "2px 0" }}
                  onClick={() => openModal(props.session, r.id)}
                >
                  <span style={{ color: on() ? glyph(r).color : MUTED }}>{glyph(r).text} </span>
                  <span style={{ color: r.override === "deny" ? TONE.deny : r.override === "allow" ? TONE.allow : MUTED }}>{shorten(r, 80)}</span>
                </div>
              )}
            </For>
            <Show when={rows().length === 0}><div style={{ color: MUTED }}>no tool calls yet</div></Show>
          </div>
          <div
            style={{ "container-type": "inline-size", display: "flex", gap: "8px", "align-items": "center", padding: "8px 12px", "border-top": "1px solid var(--border-weak-base, rgba(128,128,128,.25))", "flex-shrink": 0 }}
          >
            <style>{"@container (max-width: 380px) { .am-label { display: none; } }"}</style>
            <div style={{ display: "flex", gap: "8px", "align-items": "center", "min-width": "0" }}>
              <ui.Tooltip value={on() ? ((state()?.guard ?? 0) > 0 ? `Auto mode on guard · ${state()!.guard} reviews left` : "Auto mode on") : "Auto mode off"}>
                <span style={{ display: "inline-flex", "align-items": "center", color: !on() ? MUTED : (state()?.guard ?? 0) > 0 ? TONE.ask : undefined }}>
                  <Show when={reviewing()} fallback={<ui.Icon name={ctx.icons.shield} size="small" />}>
                    <ui.Loader size="small" />
                  </Show>
                </span>
              </ui.Tooltip>
              <Show when={state()?.yoloEdits}>
                <ui.Tooltip value="File yolo"><span>✎</span></ui.Tooltip>
              </Show>
              <span style={{ color: MUTED, "white-space": "nowrap" }}>{formatUsd(state()?.cost ?? emptyCost())}</span>
            </div>
            <div style={{ display: "flex", gap: "8px", "align-items": "center", "margin-left": "auto", "flex-shrink": 0 }}>
              <ui.Tooltip value="Open details">
                <ui.Button variant="ghost" size="small" icon="menu" onClick={() => openModal(props.session)}><span class="am-label">open details</span></ui.Button>
              </ui.Tooltip>
              <ui.Tooltip value="Settings">
                <ui.Button variant="ghost" size="small" icon="settings-gear" onClick={() => openModal(props.session, undefined, "settings")}><span class="am-label">settings</span></ui.Button>
              </ui.Tooltip>
              <ui.Button variant={on() ? "contrast" : "ghost"} size="small" onClick={() => void call("setGlobal", props.session, { enabled: !on() })}>
                {on() ? "ON" : "OFF"}
              </ui.Button>
            </div>
          </div>
        </div>
      );
    };

    const tab: PanelTab = {
      id: "decisions",
      get title() {
        return "Auto mode";
      },
      closable: "compact",
      fallback: true,
    };
    ctx.add(Panel, {
      id: "decisions",
      region: "side",
      list: (input) => (input.open.includes("decisions") ? [tab] : []),
      render: (props) => <Compact session={props.session} />,
    });

    ctx.add(MenuItem, (): MenuItem => {
      const session = ctx.sessions.current();
      return {
        menu: "session.panel",
        id: "decisions",
        title: "Auto mode",
        icon: ctx.icons.shield,
        description: formatUsd(store.states[key(session)]?.cost ?? emptyCost()),
        opened: !!session && ctx.layout.state(`${ctx.id}:decisions`, session) !== "closed",
        run: () => {
          if (session) ctx.layout.open(`${ctx.id}:decisions`, session);
        },
      };
    });

    // In a session: next to the context and details buttons in the header. It opens the Auto mode tab in the side region
    // (the native view); the tab's heading and buttons lead on to the modal.
    ctx.add(Slot, {
      at: "session.header",
      order: -10,
      render: (input) => {
        createEffect(track(() => input.session.id, () => void refresh(input.session)));
        const state = () => store.states[key(input.session)];
        const reviewing = () => state()?.records?.some((r) => r.status === "reviewing") ?? false;
        return (
          <ctx.ui.Tooltip value={`Auto mode ${formatUsd(state()?.cost ?? emptyCost())}`}>
            <ctx.ui.IconButton
              icon={ctx.icons.shield}
              label="Auto mode"
              variant="ghost"
              busy={reviewing()}
              pressed={state()?.enabled}
              onClick={() => ctx.layout.open(`${ctx.id}:decisions`, input.session)}
            />
          </ctx.ui.Tooltip>
        );
      },
    });

    // On the start screen, where there is no session, where there is no session.
    ctx.add(TitlebarItem, (): TitlebarItem | undefined => {
      if (ctx.sessions.current()) return undefined;
      const state = store.states[key(ctx.sessions.current())];
      return {
        id: "auto-mode",
        label: `Auto mode ${formatUsd(state?.cost ?? emptyCost())}`,
        icon: ctx.icons.shield,
        pressed: state?.enabled,
        run: () => openModal(ctx.sessions.current()),
      };
    });

    ctx.add(Command, () => ({
      id: "open",
      title: "Show auto mode decisions",
      group: "Auto mode",
      slash: { name: "auto-mode" },
      run: () => openModal(ctx.sessions.current()),
    }));

    // The TUI's `<leader>d` (the `keybind` option, `leader` for the leader chord; default ctrl+o).
    const offKeys = installLeader(ctx.options.leader as string | undefined, [
      { bind: typeof ctx.options.keybind === "string" ? ctx.options.keybind : "<leader>d", run: () => openModal(ctx.sessions.current()) },
    ]);

    return () => {
      stop?.();
      offKeys();
    };
  },
});
