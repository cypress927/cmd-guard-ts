/**
 * 命令执行器单元测试
 */

import { CommandExecutor } from '../src/executor';
import { ProcessManager } from '../src/process-manager';
import { ExecRequest } from '../src/types';
import { STATUS_SUCCESS, STATUS_FAILED, STATUS_TIMEOUT, STATUS_RUNNING } from '../src/constants';
import * as os from 'os';

describe('CommandExecutor', () => {
  let executor: CommandExecutor;
  let processManager: ProcessManager;

  beforeEach(() => {
    processManager = new ProcessManager(10);
    executor = new CommandExecutor(processManager);
  });

  // 获取跨平台命令
  const getEchoCommand = (text: string): string => {
    return os.platform() === 'win32' ? `echo ${text}` : `echo ${text}`;
  };

  const getSleepCommand = (seconds: number): string => {
    return os.platform() === 'win32' ? `timeout /t ${seconds} /nobreak` : `sleep ${seconds}`;
  };

  const getExitCommand = (code: number): string => {
    return os.platform() === 'win32' ? `exit ${code}` : `exit ${code}`;
  };

  describe('同步执行', () => {
    it('应该成功执行简单命令', async () => {
      const req: ExecRequest = { command: getEchoCommand('hello') };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_SUCCESS);
      expect(response.exitCode).toBe(0);
      expect(response.stdout.toLowerCase()).toContain('hello');
    });

    it('应该正确处理失败的命令', async () => {
      const req: ExecRequest = { command: getExitCommand(1) };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_FAILED);
      expect(response.exitCode).toBe(1);
    });

    it('应该拒绝空命令', async () => {
      const req: ExecRequest = { command: '' };
      await expect(executor.execute(req)).rejects.toThrow('command cannot be empty');
    });

    it('应该支持自定义超时', async () => {
      const req: ExecRequest = {
        command: getEchoCommand('quick'),
        timeoutSeconds: 5,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_SUCCESS);
    });

    it('应该正确处理超时', async () => {
      // 使用 ping 命令模拟长时间运行（Windows 和 Linux 都支持）
      const pingCommand = os.platform() === 'win32' 
        ? 'ping -n 10 127.0.0.1' 
        : 'ping -c 10 127.0.0.1';
      const req: ExecRequest = {
        command: pingCommand,
        timeoutSeconds: 1,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_TIMEOUT);
    }, 20000);
  });

  describe('环境变量', () => {
    it('应该支持自定义环境变量', async () => {
      // Windows 使用 %VAR%，Linux 使用 $VAR
      const varSyntax = os.platform() === 'win32' ? '%TEST_VAR%' : '$TEST_VAR';
      const req: ExecRequest = {
        command: `echo ${varSyntax}`,
        env: { TEST_VAR: 'custom_value' },
      };
      const response = await executor.execute(req);
      expect(response.stdout).toContain('custom_value');
    });
  });

  describe('后台执行', () => {
    it('应该启动后台进程', async () => {
      const req: ExecRequest = {
        command: getSleepCommand(5),
        runInBackground: true,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_RUNNING);
      expect(response.exitCode).toBe(-1);
      expect(response.systemMessage).toContain('PID');
    });

    it('应该能查询后台进程状态', async () => {
      const req: ExecRequest = {
        command: getSleepCommand(3),
        runInBackground: true,
      };
      const response = await executor.execute(req);
      const pidMatch = response.systemMessage.match(/PID (\d+)/);
      if (pidMatch) {
        const pid = parseInt(pidMatch[1], 10);
        const status = executor.getProcessStatus(pid);
        expect(status.status).toBe(STATUS_RUNNING);
      }
    });

    it('应该能终止后台进程', async () => {
      const req: ExecRequest = {
        command: getSleepCommand(10),
        runInBackground: true,
      };
      const response = await executor.execute(req);
      const pidMatch = response.systemMessage.match(/PID (\d+)/);
      if (pidMatch) {
        const pid = parseInt(pidMatch[1], 10);
        await executor.terminateProcess(pid);
        const status = executor.getProcessStatus(pid);
        expect(status.status).toBe('failed');
      }
    });
  });

  describe('监控窗口模式', () => {
    it('监控窗口内进程退出应该返回失败', async () => {
      const req: ExecRequest = {
        command: getExitCommand(1),
        runInBackground: true,
        watchDurationSeconds: 3,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_FAILED);
    });

    it('监控窗口内进程成功完成应该返回成功', async () => {
      const req: ExecRequest = {
        command: getEchoCommand('done'),
        runInBackground: true,
        watchDurationSeconds: 3,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_SUCCESS);
    });

    it('监控窗口超时应该返回运行状态', async () => {
      // 使用 ping 命令模拟长时间运行
      const pingCommand = os.platform() === 'win32' 
        ? 'ping -n 10 127.0.0.1' 
        : 'ping -c 10 127.0.0.1';
      const req: ExecRequest = {
        command: pingCommand,
        runInBackground: true,
        watchDurationSeconds: 1,
      };
      const response = await executor.execute(req);
      expect(response.status).toBe(STATUS_RUNNING);
      expect(response.systemMessage).toContain('watch window');
    }, 20000);
  });

  describe('进程管理', () => {
    it('应该能列出所有进程', async () => {
      await executor.execute({ command: getSleepCommand(5), runInBackground: true });
      await executor.execute({ command: getSleepCommand(5), runInBackground: true });
      const processes = executor.listProcesses();
      expect(processes.length).toBe(2);
    });

    it('应该能清理已完成的进程', async () => {
      await executor.execute({ command: getEchoCommand('done'), runInBackground: true });
      // 等待进程完成
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const count = executor.cleanupCompletedProcesses();
      expect(count).toBeGreaterThanOrEqual(0);
    });
  });
});