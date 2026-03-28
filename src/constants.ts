/**
 * 常量定义
 * 包含默认配置、缓冲区大小、状态常量、错误类型
 */

// 默认配置常量
export const DEFAULT_TIMEOUT_SECONDS = 30;
export const MAX_OUTPUT_BYTES = 8192; // 8KB
export const TRUNCATE_HEAD_BYTES = 4096; // 4KB
export const TRUNCATE_TAIL_BYTES = 4096; // 4KB
export const DEFAULT_HTTP_PORT = 8080;
export const DEFAULT_MAX_PROCESSES = 100;

// 截断提示模板
export const TRUNCATE_PLACEHOLDER = '\n... [TRUNCATED: %d bytes omitted] ...\n';

// 执行状态常量
export const STATUS_SUCCESS = 'success';
export const STATUS_FAILED = 'failed';
export const STATUS_TIMEOUT = 'timeout';
export const STATUS_KILLED = 'killed';
export const STATUS_RUNNING = 'running';

// 后台进程状态常量
export const PROCESS_STATUS_RUNNING = 'running';
export const PROCESS_STATUS_COMPLETED = 'completed';
export const PROCESS_STATUS_FAILED = 'failed';

// 预定义错误类
export class ExecGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExecGuardError';
  }
}

export class EmptyCommandError extends ExecGuardError {
  constructor() {
    super('command cannot be empty');
    this.name = 'EmptyCommandError';
  }
}

export class ProcessNotFoundError extends ExecGuardError {
  constructor(pid?: number) {
    super(pid ? `process ${pid} not found` : 'process not found');
    this.name = 'ProcessNotFoundError';
  }
}

export class TimeoutExceededError extends ExecGuardError {
  constructor(timeout?: number) {
    super(timeout ? `execution timeout exceeded (${timeout}s)` : 'execution timeout exceeded');
    this.name = 'TimeoutExceededError';
  }
}

export class ProcessAlreadyExistsError extends ExecGuardError {
  constructor(pid: number) {
    super(`process ${pid} already exists`);
    this.name = 'ProcessAlreadyExistsError';
  }
}

export class InvalidWorkingDirError extends ExecGuardError {
  constructor(dir: string) {
    super(`invalid working directory: ${dir}`);
    this.name = 'InvalidWorkingDirError';
  }
}

export class MaxProcessesReachedError extends ExecGuardError {
  constructor(max: number) {
    super(`max process limit reached: ${max}`);
    this.name = 'MaxProcessesReachedError';
  }
}

// 导出错误实例（便于直接使用）
export const ErrEmptyCommand = new EmptyCommandError();
export const ErrProcessNotFound = new ProcessNotFoundError();
export const ErrTimeoutExceeded = new TimeoutExceededError();
export const ErrProcessAlreadyExists = new ProcessAlreadyExistsError(0);
export const ErrInvalidWorkingDir = new InvalidWorkingDirError('');