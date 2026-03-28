/**
 * 后台进程管理器
 * 提供线程安全的进程注册、查询、终止功能
 */

import { ChildProcess } from 'child_process';
import { BackgroundProcess, ProcessStatus, ProcessInfo } from './types';
import {
  ProcessNotFoundError,
  ProcessAlreadyExistsError,
  MaxProcessesReachedError,
  PROCESS_STATUS_RUNNING,
  PROCESS_STATUS_COMPLETED,
  PROCESS_STATUS_FAILED,
  DEFAULT_MAX_PROCESSES,
} from './constants';
import { RingBuffer, createRingBuffer } from './ringbuf';
import { killProcess } from './platform';

/**
 * 后台进程扩展结构（包含 RingBuffer）
 */
interface ManagedProcess extends BackgroundProcess {
  stdoutBuffer: RingBuffer;
  stderrBuffer: RingBuffer;
  childProcess: ChildProcess;
  cancelCallback?: () => void;
}

/**
 * 进程管理器
 */
export class ProcessManager {
  private processes: Map<number, ManagedProcess> = new Map();
  private readonly maxProcesses: number;

  constructor(maxProcesses: number = DEFAULT_MAX_PROCESSES) {
    this.maxProcesses = maxProcesses;
  }

  /**
   * 注册新的后台进程
   */
  register(
    pid: number,
    command: string,
    childProcess: ChildProcess,
    cancelCallback?: () => void
  ): ManagedProcess {
    if (this.processes.size >= this.maxProcesses) {
      throw new MaxProcessesReachedError(this.maxProcesses);
    }

    if (this.processes.has(pid)) {
      throw new ProcessAlreadyExistsError(pid);
    }

    const process: ManagedProcess = {
      pid,
      command,
      startTime: new Date(),
      status: PROCESS_STATUS_RUNNING,
      exitCode: -1,
      watchDuration: 0,
      watchCompleted: false,
      stdoutBuffer: createRingBuffer(),
      stderrBuffer: createRingBuffer(),
      childProcess,
      cancelCallback,
    };

    this.processes.set(pid, process);
    return process;
  }

  /**
   * 获取进程信息
   */
  get(pid: number): ManagedProcess | undefined {
    return this.processes.get(pid);
  }

  /**
   * 获取进程状态
   */
  getStatus(pid: number): ProcessStatus {
    const proc = this.processes.get(pid);
    if (!proc) {
      throw new ProcessNotFoundError(pid);
    }

    return {
      pid: proc.pid,
      status: proc.status,
      exitCode: proc.exitCode,
      command: proc.command,
      startTime: proc.startTime.toISOString(),
      endTime: proc.endTime?.toISOString(),
      watchDurationSeconds: proc.watchDuration,
      watchCompleted: proc.watchCompleted,
    };
  }

  /**
   * 获取进程完整信息（含输出）
   */
  getProcessInfo(pid: number): ProcessInfo {
    const proc = this.processes.get(pid);
    if (!proc) {
      throw new ProcessNotFoundError(pid);
    }

    const status = this.getStatus(pid);
    return {
      ...status,
      stdout: proc.stdoutBuffer.toString(),
      stderr: proc.stderrBuffer.toString(),
    };
  }

  /**
   * 终止进程
   */
  async terminate(pid: number): Promise<void> {
    const proc = this.processes.get(pid);
    if (!proc) {
      throw new ProcessNotFoundError(pid);
    }

    // 调用取消回调（如果设置了超时）
    if (proc.cancelCallback) {
      proc.cancelCallback();
    }

    // 杀死进程
    await killProcess(proc.childProcess);

    // 更新状态
    proc.status = PROCESS_STATUS_FAILED;
    proc.endTime = new Date();
    proc.exitCode = -1;
  }

  /**
   * 移除进程记录
   */
  remove(pid: number): void {
    this.processes.delete(pid);
  }

  /**
   * 清理已完成的进程记录
   */
  cleanupCompleted(): number {
    let count = 0;
    for (const [pid, proc] of this.processes) {
      if (proc.status === PROCESS_STATUS_COMPLETED || proc.status === PROCESS_STATUS_FAILED) {
        this.processes.delete(pid);
        count++;
      }
    }
    return count;
  }

  /**
   * 列出所有进程
   */
  list(): ProcessStatus[] {
    const statuses: ProcessStatus[] = [];
    for (const proc of this.processes.values()) {
      statuses.push({
        pid: proc.pid,
        status: proc.status,
        exitCode: proc.exitCode,
        command: proc.command,
        startTime: proc.startTime.toISOString(),
        endTime: proc.endTime?.toISOString(),
        watchDurationSeconds: proc.watchDuration,
        watchCompleted: proc.watchCompleted,
      });
    }
    return statuses;
  }

  /**
   * 获取进程数量
   */
  size(): number {
    return this.processes.size;
  }

  /**
   * 更新进程状态
   */
  updateStatus(pid: number, updates: Partial<ManagedProcess>): void {
    const proc = this.processes.get(pid);
    if (proc) {
      Object.assign(proc, updates);
    }
  }

  /**
   * 获取进程的 stdout Buffer
   */
  getStdoutBuffer(pid: number): RingBuffer | undefined {
    const proc = this.processes.get(pid);
    return proc?.stdoutBuffer;
  }

  /**
   * 获取进程的 stderr Buffer
   */
  getStderrBuffer(pid: number): RingBuffer | undefined {
    const proc = this.processes.get(pid);
    return proc?.stderrBuffer;
  }
}