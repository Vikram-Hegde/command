/* actions/execute.ts — one interpreter for action runs, shared by content and popup. */
import type { Action, LocalActionId } from './registry.js';
import type { HandlerId } from './handlers.js';

export interface PageInfo {
  url: string;
  title: string;
}

export interface ActionHost {
  exec(action: HandlerId, payload?: Record<string, unknown>): Promise<unknown>;
  clipboard(text: string): Promise<void>;
  pageInfo(): PageInfo | Promise<PageInfo>;
  local?(action: LocalActionId): unknown;
  beforeCapture?(): Promise<void>;
}

export async function runAction(def: Action, host: ActionHost): Promise<void> {
  const run = def.run;
  switch (run.type) {
    case 'local':
      if (host.local) await host.local(run.action);
      return;
    case 'clipboard': {
      const info = await host.pageInfo();
      const text = run.field === 'url' ? info.url : `[${info.title}](${info.url})`;
      await host.clipboard(text);
      return;
    }
    case 'exec':
      if (run.before === 'capture') await host.beforeCapture?.();
      await host.exec(run.action, run.payload);
      return;
    case 'engine':
      return;
  }
}
