import type { DemoStream, GameEngine } from '@kiro-boss/game-engine';
import type { KiroEvent } from '@kiro-boss/protocol';
import type { SimAction } from './dock.js';
/** Manual Kiro events for the preview's simulator panel and keyboard shortcuts. */
export function createSimulator(demo: DemoStream, engine: GameEngine): (action: SimAction) => void {
  let crewCount = 0;
  const main = 'sess_main';
  const tool = (toolName: string, extra: Partial<KiroEvent> = {}) =>
    demo.fire({ trigger: 'PostToolUse', sessionId: main, toolName, ...extra });
  return (action) => {
    if (action !== 'auto' && demo.auto) {
      demo.auto = false;
      demo.clear();
    }
    switch (action) {
      case 'prompt': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: main, prompt: 'manual prompt' });
      case 'read': return tool('read_file');
      case 'write': return tool('fs_write', { lines: 60 });
      case 'shell': return tool('execute_pwsh');
      case 'web': return tool('web_fetch');
      case 'mcp': return tool('mcp_docs_search');
      case 'pass': return tool('execute_pwsh', { test: 'pass' });
      case 'fail': return tool('execute_pwsh', { test: 'fail' });
      case 'commit': return tool('execute_pwsh', { commit: true });
      case 'crew': {
        const id = `sess_crew_manual_${++crewCount}`;
        demo.fire({ trigger: 'UserPromptSubmit', sessionId: id, prompt: '<workflow_prompt>manual', brief: true });
        return demo.fire({ trigger: 'PostToolUse', sessionId: id, toolName: 'read_file' });
      }
      case 'window': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: 'sess_window', prompt: 'side' });
      case 'cli': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: 'sess_cli', prompt: 'side', host: 'cli' });
      case 'stop':
        for (const id of [...engine.world.activeSessions]) demo.fire({ trigger: 'Stop', sessionId: id });
        return;
      case 'auto':
        demo.auto = !demo.auto;
        if (!demo.auto) demo.clear();
        return;
    }
  };
}
