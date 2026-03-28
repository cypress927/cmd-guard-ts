/**
 * 命令执行器
 * 提供同步和异步两种执行模式，支持超时控制和输出截断
 */

import { ExecRequest, ExecResponse, ProcessStatus, ProcessInfo } from './types';
import {
  EmptyCommandError,
  TimeoutExceededError,
  ProcessNotFoundError,
  DEFAULT_TIMEOUT_SECONDS,
  STATUS_SUCCESS,
  STATUS_FAILED,
  STATUS_TIMEOUT,
  STATUS_RUNNING,
  PROCESS_STATUS_RUNNING,
  PROCESS_STATUS_COMPLETED,
  PROCESS_STATUS_FAILED,
} from './constants';
import { RingBuffer, createRingBuffer } from './ringbuf';
import { buildCommand, validateWorkingDir, killProcess } from './platform';
import { ProcessManager } from './process-manager';

/**
 * 命令执行器
 */
export class CommandExecutor {
  private processManager: ProcessManager;

  constructor(processManager: ProcessManager) {
    this.processManager = processManager;
  }

  /**
   * 执行命令（主入口）
   * 根据请求的 runInBackground 字段决定同步或异步执行
   */
  async execute(req: ExecRequest): Promise<ExecResponse> {
    // 验证请求
    this.validateRequest(req);

    // 验证工作目录
    if (req.workingDir) {
      validateWorkingDir(req.workingDir);
    }

    if (req.runInBackground) {
      return this.executeBackground(req);
    }
    return this.executeSync(req);
  }

  /**
   * 验证请求的合法性
   */
  private validateRequest(req: ExecRequest): void {
    if (!req.command || req.command.trim() === '') {
      throw new EmptyCommandError();
    }
  }

  /**
   * 获取超时时间（带默认值）
   */
  private getTimeout(req: ExecRequest): number {
    return req.timeoutSeconds && req.timeoutSeconds > 0
      ? req.timeoutSeconds
      : DEFAULT_TIMEOUT_SECONDS;
  }

  /**
   * 获取监控窗口时长
   */
  private getWatchDuration(req: ExecRequest): number {
    return req.watchDurationSeconds && req.watchDurationSeconds > 0
      ? req.watchDurationSeconds
      : 0;
  }

  /**
   * 是否启用了监控窗口
   */
  private hasWatchWindow(req: ExecRequest): boolean {
    return (req.runInBackground ?? false) && this.getWatchDuration(req) > 0;
  }

  /**
   * 同步执行命令
   */
  private async executeSync(req: ExecRequest): Promise<ExecResponse> {
    const timeout = this.getTimeout(req);
    const stdoutBuffer = createRingBuffer();
    const stderrBuffer = createRingBuffer();

    const childProcess = buildCommand(req.command, req.workingDir, req.env);

    // 创建超时控制器
    let timeoutId: NodeJS.Timeout | null = null;
    let isTimeout = false;

    const timeoutPromise = new Promise<ExecResponse>((resolve) => {
      timeoutId = setTimeout(async () => {
        isTimeout = true;
        await killProcess(childProcess);
        resolve({
          status: STATUS_TIMEOUT,
          exitCode: -1,
          stdout: stdoutBuffer.toString(),
          stderr: stderrBuffer.toString(),
          systemMessage: new TimeoutExceededError(timeout).message,
        });
      }, timeout * 1000);
    });

    // 捕获输出
    if (childProcess.stdout) {
      childProcess.stdout.on('data', (data: Buffer) => {
        stdoutBuffer.write(data);
      });
    }

    if (childProcess.stderr) {
      childProcess.stderr.on('data', (data: Buffer) => {
        stderrBuffer.write(data);
      });
    }

    // 执行完成 Promise
    const executionPromise = new Promise<ExecResponse>((resolve) => {
      childProcess.on('close', (code) => {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        if (isTimeout) {
          // 已被超时处理
          return;
        }

        const exitCode = code ?? -1;
        const status = exitCode === 0 ? STATUS_SUCCESS : STATUS_FAILED;
        const systemMessage =
          exitCode === 0
            ? 'command executed successfully'
            : `command exited with code ${exitCode}`;

        resolve({
          status,
          exitCode,
          stdout: stdoutBuffer.toString(),
          stderr: stderrBuffer.toString(),
          systemMessage,
        });
      });

      childProcess.on('error', (err) => {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        resolve({
          status: STATUS_FAILED,
          exitCode: -1,
          stdout: stdoutBuffer.toString(),
          stderr: stderrBuffer.toString(),
          systemMessage: `execution error: ${err.message}`,
        });
      });
    });

    // 等待执行完成或超时
    return Promise.race([executionPromise, timeoutPromise]);
  }

  /**
   * 后台执行命令
   * 支持监控窗口模式
   */
  private async executeBackground(req: ExecRequest): Promise<ExecResponse> {
    const timeout = this.getTimeout(req);
    const watchDuration = this.getWatchDuration(req);

    const childProcess = buildCommand(req.command, req.workingDir, req.env);

    // 等待进程启动
    await new Promise<void>((resolve, reject) => {
      childProcess.on('spawn', () => resolve());
      childProcess.on('error', (err) => reject(err));
    });

    const pid = childProcess.pid!;
    const stdoutBuffer = createRingBuffer();
    const stderrBuffer = createRingBuffer();

    // 创建超时控制器
    let timeoutId: NodeJS.Timeout | null = null;
    const cancelCallback = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };

    // 注册进程
    const managedProcess = this.processManager.register(
      pid,
      req.command,
      childProcess,
      cancelCallback
    );

    // 捕获输出
    if (childProcess.stdout) {
      childProcess.stdout.on('data', (data: Buffer) => {
        stdoutBuffer.write(data);
      });
    }

    if (childProcess.stderr) {
      childProcess.stderr.on('data', (data: Buffer) => {
        stderrBuffer.write(data);
      });
    }

    // 设置超时
    timeoutId = setTimeout(async () => {
      await killProcess(childProcess);
      this.processManager.updateStatus(pid, {
        status: PROCESS_STATUS_FAILED,
        endTime: new Date(),
        exitCode: -1,
      });
    }, timeout * 1000);

    // 进程完成处理
    childProcess.on('close', (code) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      const exitCode = code ?? -1;
      const status = exitCode === 0 ? PROCESS_STATUS_COMPLETED : PROCESS_STATUS_FAILED;
      this.processManager.updateStatus(pid, {
        status,
        exitCode,
        endTime: new Date(),
      });
    });

    childProcess.on('error', (err) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      this.processManager.updateStatus(pid, {
        status: PROCESS_STATUS_FAILED,
        exitCode: -1,
        endTime: new Date(),
        error: err,
      });
    });

    // 检查是否启用监控窗口
    if (watchDuration > 0) {
      return this.executeWithWatchWindow(pid, watchDuration, stdoutBuffer, stderrBuffer);
    }

    // 无监控窗口：立即返回
    return {
      status: STATUS_RUNNING,
      exitCode: -1,
      stdout: '',
      stderr: '',
      systemMessage: `process started with PID ${pid}`,
    };
  }

  /**
   * 带监控窗口的后台执行
   * 等待 watchDuration 秒观察进程状态
   */
  private async executeWithWatchWindow(
    pid: number,
    watchDuration: number,
    stdoutBuffer: RingBuffer,
    stderrBuffer: RingBuffer
  ): Promise<ExecResponse> {
    const watchPromise = new Promise<ExecResponse>((resolve) => {
      const watchTimeoutId = setTimeout(() => {
        // 监控窗口超时，进程仍在运行
        this.processManager.updateStatus(pid, {
          watchCompleted: true,
          watchDuration,
        });

        resolve({
          status: STATUS_RUNNING,
          exitCode: -1,
          stdout: stdoutBuffer.toString(),
          stderr: stderrBuffer.toString(),
          systemMessage: `process running with PID ${pid}, watch window (${watchDuration}s) elapsed`,
        });
      }, watchDuration * 1000);

      // 监听进程退出
      const proc = this.processManager.get(pid);
      if (proc?.childProcess) {
        proc.childProcess.on('close', (code) => {
          clearTimeout(watchTimeoutId);

          const exitCode = code ?? -1;
          const status = exitCode === 0 ? STATUS_SUCCESS : STATUS_FAILED;

          this.processManager.updateStatus(pid, {
            status: exitCode === 0 ? PROCESS_STATUS_COMPLETED : PROCESS_STATUS_FAILED,
            exitCode,
            endTime: new Date(),
            watchCompleted: true,
          });

          resolve({
            status,
            exitCode,
            stdout: stdoutBuffer.toString(),
            stderr: stderrBuffer.toString(),
            systemMessage:
              exitCode === 0
                ? 'process completed during watch window'
                : `process exited during watch window with code ${exitCode}`,
          });
        });
      }
    });

    return watchPromise;
  }

  /**
   * 获取后台进程状态
   */
  getProcessStatus(pid: number): ProcessStatus {
    return this.processManager.getStatus(pid);
  }

  /**
   * 获取后台进程完整信息
   */
  getProcessInfo(pid: number): ProcessInfo {
    return this.processManager.getProcessInfo(pid);
  }

  /**
   * 终止后台进程
   */
  async terminateProcess(pid: number): Promise<void> {
    await this.processManager.terminate(pid);
  }

  /**
   * 列出所有后台进程
   */
  listProcesses(): ProcessStatus[] {
    return this.processManager.list();
  }

  /**
   * 清理已完成的进程记录
   */
  cleanupCompletedProcesses(): number {
    return this.processManager.cleanupCompleted();
  }
}