/**
 * 跨平台命令构建
 * 根据不同操作系统包装命令，确保跨平台兼容性
 */

import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import kill from 'tree-kill';
import { InvalidWorkingDirError } from './constants';

/**
 * 构建跨平台命令
 * Windows: 使用 cmd.exe /c <command>
 * Linux/macOS: 使用 bash -c "<command>"
 */
export function buildCommand(
  command: string,
  workingDir?: string,
  env?: Record<string, string>
): ChildProcess {
  const platform = os.platform();
  let shell: string;
  let shellArgs: string[];

  if (platform === 'win32') {
    shell = 'cmd.exe';
    shellArgs = ['/c', command];
  } else {
    shell = 'bash';
    shellArgs = ['-c', command];
  }

  // 合并环境变量（继承宿主机 + 自定义覆盖）
  const mergedEnv = { ...process.env, ...env };

  // 确定工作目录
  const cwd = workingDir || process.cwd();

  // 创建子进程
  const childProcess = spawn(shell, shellArgs, {
    cwd,
    env: mergedEnv,
    // Windows 和 Unix 都需要设置进程组以便统一杀死
    windowsHide: true,
    detached: platform !== 'win32', // Unix 上创建独立进程组
  });

  return childProcess;
}

/**
 * 验证工作目录
 */
export function validateWorkingDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    throw new InvalidWorkingDirError(dir);
  }
  const stats = fs.statSync(dir);
  if (!stats.isDirectory()) {
    throw new InvalidWorkingDirError(`${dir} is not a directory`);
  }
}

/**
 * 杀死进程及其所有子进程
 * 使用 tree-kill 实现跨平台进程终止
 */
export function killProcess(childProcess: ChildProcess | null): Promise<void> {
  if (!childProcess || !childProcess.pid) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    kill(childProcess.pid!, 'SIGKILL', (err) => {
      if (err) {
        // 尝试直接杀死进程
        try {
          childProcess.kill('SIGKILL');
          resolve();
        } catch (killErr) {
          reject(killErr);
        }
      } else {
        resolve();
      }
    });
  });
}

/**
 * 获取当前平台的 shell 命令格式
 */
export function getShellCommand(): string {
  const platform = os.platform();
  if (platform === 'win32') {
    return 'cmd.exe /c';
  }
  return 'bash -c';
}

/**
 * 获取平台名称
 */
export function getPlatform(): 'windows' | 'linux' | 'macos' | 'other' {
  const platform = os.platform();
  if (platform === 'win32') return 'windows';
  if (platform === 'linux') return 'linux';
  if (platform === 'darwin') return 'macos';
  return 'other';
}