import readline from 'node:readline';
import type { Readable } from 'node:stream';
import pc from 'picocolors';

// Pick a harmonious set of vibrant ANSI colors from picocolors
const COLOR_PALETTE = [
  pc.cyan,
  pc.green,
  pc.yellow,
  pc.magenta,
  pc.blue,
  pc.red,
  // Bold versions for contrast
  (s: string) => pc.bold(pc.cyan(s)),
  (s: string) => pc.bold(pc.green(s)),
  (s: string) => pc.bold(pc.yellow(s)),
  (s: string) => pc.bold(pc.magenta(s)),
  (s: string) => pc.bold(pc.blue(s)),
];

export class LogMultiplexer {
  private projectColors = new Map<string, (s: string) => string>();
  private colorIndex = 0;

  /**
   * Returns or assigns a unique color function for a project.
   */
  public getColorForProject(name: string): (s: string) => string {
    let colorFn = this.projectColors.get(name);
    if (!colorFn) {
      colorFn = COLOR_PALETTE[this.colorIndex % COLOR_PALETTE.length];
      this.colorIndex++;
      this.projectColors.set(name, colorFn);
    }
    return colorFn;
  }

  /**
   * Attaches stdout and stderr streams of a child process to multiplexed logging.
   */
  public attach(name: string, stdout: Readable | null, stderr: Readable | null) {
    const colorFn = this.getColorForProject(name);
    const prefix = pc.bold(colorFn(`[${name}]`));

    if (stdout) {
      const rlStdout = readline.createInterface({
        input: stdout,
        terminal: false,
      });
      rlStdout.on('line', (line) => {
        process.stdout.write(`${prefix} ${line}\n`);
      });
    }

    if (stderr) {
      const rlStderr = readline.createInterface({
        input: stderr,
        terminal: false,
      });
      rlStderr.on('line', (line) => {
        // We write to stderr to preserve standard stream routing, and optionally style the text red/dimmed
        process.stderr.write(`${prefix} ${pc.red(line)}\n`);
      });
    }
  }

  /**
   * Logs a general system message from Fraktos itself.
   */
  public logSystem(message: string) {
    const prefix = pc.bold(pc.gray('[fraktos]'));
    process.stdout.write(`${prefix} ${message}\n`);
  }

  /**
   * Logs a system warning from Fraktos.
   */
  public logWarning(message: string) {
    const prefix = pc.bold(pc.yellow('[fraktos]'));
    process.stderr.write(`${prefix} ${pc.yellow(message)}\n`);
  }

  /**
   * Logs a system error from Fraktos.
   */
  public logError(message: string) {
    const prefix = pc.bold(pc.red('[fraktos]'));
    process.stderr.write(`${prefix} ${pc.red(pc.bold(message))}\n`);
  }
}

// Global logger instance
export const logger = new LogMultiplexer();
