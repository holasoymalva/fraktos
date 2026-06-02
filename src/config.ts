import fs from 'node:fs';
import path from 'node:path';

export interface ProjectConfig {
  name: string;
  path: string;
  command: string;
  env?: Record<string, string>;
  depends_on?: string[];
}

export interface FraktosConfig {
  projects: ProjectConfig[];
}

/**
 * Validates the loaded Fraktos configuration object.
 * Throws an Error with details if validation fails.
 */
export function validateConfig(config: any): FraktosConfig {
  if (!config || typeof config !== 'object') {
    throw new Error('Configuration must be a valid JSON object.');
  }

  if (!Array.isArray(config.projects)) {
    throw new Error('Configuration must have a "projects" array.');
  }

  const projectNames = new Set<string>();

  // First pass: Basic schema validation and collect names
  for (const [index, project] of config.projects.entries()) {
    if (!project || typeof project !== 'object') {
      throw new Error(`Project at index ${index} must be an object.`);
    }

    if (typeof project.name !== 'string' || project.name.trim() === '') {
      throw new Error(`Project at index ${index} is missing a valid "name".`);
    }

    if (projectNames.has(project.name)) {
      throw new Error(`Duplicate project name detected: "${project.name}".`);
    }
    projectNames.add(project.name);

    if (typeof project.path !== 'string' || project.path.trim() === '') {
      throw new Error(`Project "${project.name}" is missing a valid "path".`);
    }

    if (typeof project.command !== 'string' || project.command.trim() === '') {
      throw new Error(`Project "${project.name}" is missing a valid "command".`);
    }

    if (project.env !== undefined) {
      if (typeof project.env !== 'object' || project.env === null || Array.isArray(project.env)) {
        throw new Error(`Project "${project.name}" has an invalid "env" object.`);
      }
      for (const [key, val] of Object.entries(project.env)) {
        if (typeof val !== 'string') {
          throw new Error(`Project "${project.name}" env key "${key}" must be a string value.`);
        }
      }
    }

    if (project.depends_on !== undefined) {
      if (!Array.isArray(project.depends_on)) {
        throw new Error(`Project "${project.name}" "depends_on" must be an array of project names.`);
      }
      for (const dep of project.depends_on) {
        if (typeof dep !== 'string') {
          throw new Error(`Project "${project.name}" dependency "${dep}" must be a string.`);
        }
      }
    }
  }

  // Second pass: Validate that all dependency names exist
  for (const project of config.projects) {
    if (project.depends_on) {
      for (const dep of project.depends_on) {
        if (!projectNames.has(dep)) {
          throw new Error(
            `Project "${project.name}" depends on "${dep}", but "${dep}" is not defined in the configuration.`
          );
        }
      }
    }
  }

  // Third pass: Detect circular dependencies using DFS
  detectCycles(config.projects);

  return config as FraktosConfig;
}

/**
 * Detects cycle in the project dependency tree using Depth First Search.
 * Throws an Error if a circular dependency is detected.
 */
function detectCycles(projects: ProjectConfig[]) {
  const projectMap = new Map<string, ProjectConfig>(projects.map(p => [p.name, p]));
  const visited = new Set<string>();
  const recStack = new Set<string>();
  const pathStack: string[] = [];

  function dfs(name: string) {
    visited.add(name);
    recStack.add(name);
    pathStack.push(name);

    const project = projectMap.get(name);
    if (project && project.depends_on) {
      for (const dep of project.depends_on) {
        if (!visited.has(dep)) {
          dfs(dep);
        } else if (recStack.has(dep)) {
          const cycleStart = pathStack.indexOf(dep);
          const cyclePath = [...pathStack.slice(cycleStart), dep].join(' -> ');
          throw new Error(`Circular dependency detected: ${cyclePath}`);
        }
      }
    }

    recStack.delete(name);
    pathStack.pop();
  }

  for (const project of projects) {
    if (!visited.has(project.name)) {
      dfs(project.name);
    }
  }
}

/**
 * Loads and parses the configuration file.
 * Returns the validated FraktosConfig and the directory where the config file is located (for path resolving).
 */
export function loadConfig(configPath: string): { config: FraktosConfig; configDir: string } {
  const resolvedPath = path.resolve(configPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Configuration file not found at: ${resolvedPath}`);
  }

  const fileContent = fs.readFileSync(resolvedPath, 'utf8');
  let parsedJson: any;
  try {
    parsedJson = JSON.parse(fileContent);
  } catch (err: any) {
    throw new Error(`Failed to parse configuration JSON: ${err.message}`);
  }

  const validated = validateConfig(parsedJson);
  const configDir = path.dirname(resolvedPath);

  return {
    config: validated,
    configDir,
  };
}
