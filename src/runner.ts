import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ProjectConfig, FraktosConfig } from './config.js';
import { logger } from './logger.js';

export interface ProjectProcessState {
  name: string;
  config: ProjectConfig;
  child: ChildProcess | null;
  status: 'pending' | 'starting' | 'running' | 'exited' | 'failed';
  exitCode: number | null;
}

export class FraktosRunner {
  private config: FraktosConfig;
  private configDir: string;
  private processes = new Map<string, ProjectProcessState>();
  private startedPromises = new Map<string, Promise<void>>();
  private isShuttingDown = false;

  constructor(config: FraktosConfig, configDir: string) {
    this.config = config;
    this.configDir = configDir;

    // Initialize state for each project
    for (const project of config.projects) {
      this.processes.set(project.name, {
        name: project.name,
        config: project,
        child: null,
        status: 'pending',
        exitCode: null,
      });
    }
  }

  /**
   * Returns a map of all project process states.
   */
  public getProcesses(): Map<string, ProjectProcessState> {
    return this.processes;
  }

  /**
   * Starts all projects concurrently following dependency order constraints.
   */
  public async run(): Promise<void> {
    const startPromises: Promise<void>[] = [];

    for (const project of this.config.projects) {
      startPromises.push(this.startProjectWithDeps(project.name));
    }

    // Wait for all projects to be scheduled/started (or fail)
    await Promise.all(startPromises);
    logger.logSystem('All projects have been initialized successfully.');
  }

  /**
   * Spawns a project after all of its dependencies have started.
   */
  private startProjectWithDeps(name: string): Promise<void> {
    // If we already have a promise for this project, return it (prevents duplicate work/cycles)
    let promise = this.startedPromises.get(name);
    if (promise) {
      return promise;
    }

    promise = (async () => {
      const state = this.processes.get(name);
      if (!state) {
        throw new Error(`Project state not found for: ${name}`);
      }

      // 1. Wait for all dependencies to be started
      if (state.config.depends_on && state.config.depends_on.length > 0) {
        logger.logSystem(`Project "${name}" is waiting for dependencies: ${state.config.depends_on.join(', ')}`);
        try {
          await Promise.all(
            state.config.depends_on.map((depName) => this.startProjectWithDeps(depName))
          );
        } catch (err) {
          state.status = 'failed';
          logger.logError(`Project "${name}" failed to start because a dependency failed to start.`);
          throw err;
        }
      }

      // 2. Start this project
      if (this.isShuttingDown) {
        state.status = 'failed';
        return;
      }

      await this.spawnProject(state);
    })();

    this.startedPromises.set(name, promise);
    return promise;
  }

  /**
   * Spawns the child process for a given project.
   */
  private spawnProject(state: ProjectProcessState): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const { name, config } = state;
      const absoluteCwd = path.resolve(this.configDir, config.path);

      // Validate directory exists
      if (!fs.existsSync(absoluteCwd) || !fs.statSync(absoluteCwd).isDirectory()) {
        state.status = 'failed';
        const errStr = `Directory does not exist for project "${name}": ${absoluteCwd}`;
        logger.logError(errStr);
        return reject(new Error(errStr));
      }

      logger.logSystem(`Starting project "${name}" in ${config.path}...`);
      state.status = 'starting';

      // Merge environment variables
      const runEnv = {
        ...process.env,
        ...(config.env || {}),
      };

      // Spawn in a shell and detached so it runs in its own process group.
      // This is critical for macOS/Linux to kill the command and all of its subprocesses (e.g. npm -> node).
      const child = spawn(config.command, [], {
        shell: true,
        cwd: absoluteCwd,
        env: runEnv,
        detached: true,
      });

      state.child = child;

      // Attach logging streams
      logger.attach(name, child.stdout, child.stderr);

      let resolved = false;

      // Handle successful spawn
      child.on('spawn', () => {
        state.status = 'running';
        // Wait a tiny buffer (e.g., 100ms) to ensure the process didn't crash immediately.
        setTimeout(() => {
          if (!resolved && state.status === 'running') {
            resolved = true;
            resolve();
          }
        }, 100);
      });

      // Handle immediate spawn errors (e.g., executable not found)
      child.on('error', (err) => {
        state.status = 'failed';
        logger.logError(`Project "${name}" failed to start: ${err.message}`);
        if (!resolved) {
          resolved = true;
          reject(err);
        }
      });

      // Handle process exit
      child.on('close', (code, signal) => {
        state.exitCode = code;
        if (state.status === 'starting' || state.status === 'running') {
          if (code === 0 || signal === 'SIGTERM' || signal === 'SIGKILL') {
            state.status = 'exited';
            logger.logSystem(`Project "${name}" exited cleanly (code: ${code}, signal: ${signal}).`);
          } else {
            state.status = 'failed';
            logger.logError(`Project "${name}" exited with error code ${code} (signal: ${signal}).`);
          }
        }

        // If the process dies during the initial 100ms starting phase
        if (!resolved) {
          resolved = true;
          reject(new Error(`Project "${name}" exited immediately with code ${code}`));
        }
      });
    });
  }

  /**
   * Signals the runner that shutdown is in progress.
   */
  public setShuttingDown() {
    this.isShuttingDown = true;
  }
}
