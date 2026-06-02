import { FraktosRunner } from './runner.js';
import { logger } from './logger.js';

export function setupGracefulShutdown(runner: FraktosRunner) {
  let isShuttingDown = false;

  const handleShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    runner.setShuttingDown();

    logger.logWarning(`Received signal ${signal}. Starting graceful shutdown...`);

    const activeProcesses = Array.from(runner.getProcesses().values()).filter(
      (p) => p.child && (p.status === 'running' || p.status === 'starting')
    );

    if (activeProcesses.length === 0) {
      logger.logSystem('No active processes to terminate. Exiting.');
      process.exit(0);
    }

    logger.logSystem(`Terminating ${activeProcesses.length} active process(es)...`);

    // Send SIGTERM to all process groups (negative PID)
    for (const proc of activeProcesses) {
      if (proc.child && proc.child.pid) {
        try {
          // Negative PID kills the process group leader and all descendants
          process.kill(-proc.child.pid, 'SIGTERM');
          logger.logSystem(`Sent SIGTERM to project "${proc.name}" (PGID: ${proc.child.pid})`);
        } catch (err: any) {
          logger.logError(`Failed to send SIGTERM to project "${proc.name}": ${err.message}`);
        }
      }
    }

    // Wait for all child processes to close/exit
    const exitPromises = activeProcesses.map((proc) => {
      return new Promise<void>((resolve) => {
        if (!proc.child) return resolve();
        if (proc.child.killed || proc.status === 'exited' || proc.status === 'failed') {
          return resolve();
        }

        proc.child.on('close', () => resolve());

        const checkInterval = setInterval(() => {
          if (proc.status === 'exited' || proc.status === 'failed') {
            clearInterval(checkInterval);
            resolve();
          }
        }, 100);
      });
    });

    // Wait up to 3 seconds for SIGTERM graceful shutdown, otherwise force SIGKILL
    const timeoutPromise = new Promise<boolean>((resolve) => {
      setTimeout(() => resolve(true), 3000);
    });

    const isTimeout = await Promise.race([
      Promise.all(exitPromises).then(() => false),
      timeoutPromise,
    ]);

    if (isTimeout) {
      logger.logWarning('Graceful shutdown timed out. Sending SIGKILL to remaining processes...');
      for (const proc of activeProcesses) {
        if (proc.child && proc.child.pid && proc.status !== 'exited' && proc.status !== 'failed') {
          try {
            process.kill(-proc.child.pid, 'SIGKILL');
            logger.logSystem(`Sent SIGKILL to project "${proc.name}" (PGID: ${proc.child.pid})`);
          } catch (err: any) {
            logger.logError(`Failed to send SIGKILL to project "${proc.name}": ${err.message}`);
          }
        }
      }
    } else {
      logger.logSystem('All processes terminated cleanly.');
    }

    process.exit(isTimeout ? 1 : 0);
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}
