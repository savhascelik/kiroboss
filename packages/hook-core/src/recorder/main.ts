// Recorder entry, bundled into ~/.kiro/kiro-boss/recorder.mjs.
// Contract: prints nothing to stdout or stderr and always exits 0, whatever happens.
import { runGitWorker } from './git-worker.js';
import { recordEvent } from './record.js';

const at = Date.now();
const silent = (() => true) as typeof process.stdout.write;
process.stdout.write = silent;
process.stderr.write = silent;
process.on('uncaughtException', () => process.exit(0));
process.on('unhandledRejection', () => process.exit(0));

async function main(): Promise<void> {
  const [first, second, third] = process.argv.slice(2);
  if (first === '--git-worker') {
    runGitWorker(second, third);
    return;
  }
  await recordEvent(first, process.argv[1], at);
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
