#!/usr/bin/env node

import path from 'node:path';
import { loadConfig } from './config.js';
import { FraktosRunner } from './runner.js';
import { setupGracefulShutdown } from './shutdown.js';
import { logger } from './logger.js';
import pc from 'picocolors';

function printHelp() {
  console.log(`
${pc.bold(pc.cyan('Fraktos - Multi-project Process Orchestrator & Runner'))}

${pc.bold('Usage:')}
  $ fraktos [options]

${pc.bold('Options:')}
  -c, --config <path>    Path to the configuration file (default: ./fraktos.config.json)
  -h, --help             Display this help message
  -v, --version          Display version information
`);
}

async function main() {
  const args = process.argv.slice(2);
  let configPath = 'fraktos.config.json';

  // Simple, robust custom argument parsing
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
    } else if (arg === '-v' || arg === '--version') {
      console.log('Fraktos v0.1.0');
      process.exit(0);
    } else if (arg === '-c' || arg === '--config') {
      const val = args[i + 1];
      if (!val || val.startsWith('-')) {
        logger.logError('Error: --config option requires a valid file path.');
        process.exit(1);
      }
      configPath = val;
      i++;
    } else {
      logger.logError(`Unknown option or argument: ${arg}`);
      printHelp();
      process.exit(1);
    }
  }

  logger.logSystem(`Loading configuration from ${pc.underline(configPath)}...`);

  try {
    const resolvedPath = path.resolve(process.cwd(), configPath);
    const { config, configDir } = loadConfig(resolvedPath);

    logger.logSystem(`Successfully loaded configuration with ${config.projects.length} projects.`);

    const runner = new FraktosRunner(config, configDir);

    // Setup signal traps for graceful cleanup
    setupGracefulShutdown(runner);

    // Start execution
    await runner.run();
  } catch (err: any) {
    logger.logError(`Execution failed: ${err.message}`);
    process.exit(1);
  }
}

// Check if we are running directly from node
if (process.argv[1]?.endsWith('cli.ts') || process.argv[1]?.endsWith('cli.js') || process.argv[1]?.endsWith('fraktos')) {
  main().catch((err) => {
    logger.logError(`Unhandled error: ${err.message}`);
    process.exit(1);
  });
}
export { main };
