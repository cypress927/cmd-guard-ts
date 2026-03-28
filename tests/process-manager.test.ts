/**
 * 进程管理器单元测试
 */

import { ProcessManager } from '../src/process-manager';
import {
  ProcessNotFoundError,
  ProcessAlreadyExistsError,
  MaxProcessesReachedError,
  PROCESS_STATUS_RUNNING,
  PROCESS_STATUS_COMPLETED,
  PROCESS_STATUS_FAILED,
} from '../src/constants';
import { spawn } from 'child_process';
import * as os from 'os';

describe('ProcessManager', () => {
  let manager: ProcessManager;

  beforeEach(() => {
    manager = new ProcessManager(5);
  });

  // 获取跨平台命令
  const getPlatformShell = (): string => {
    return os.platform() === 'win32' ? 'cmd.exe' : 'bash';
  };

  const getEchoArgs = (text: string): string[] => {
    return os.platform() === 'win32' ? ['/c', `echo ${text}`] : ['-c', `echo ${text}`];
  };

  const getSleepArgs = (seconds: number): string[] => {
    return os.platform() === 'win32' ? ['/c', `timeout /t ${seconds} /nobreak`] : ['-c', `sleep ${seconds}`];
  };

  describe('进程注册', () => {
    it('应该成功注册进程', () => {
      const child = spawn(getPlatformShell(), getEchoArgs('test'));
      const pid = child.pid!;
      manager.register(pid, 'echo test', child);
      expect(manager.size()).toBe(1);
      expect(manager.get(pid)).toBeDefined();
    });

    it('应该拒绝重复注册', () => {
      const child = spawn(getPlatformShell(), getEchoArgs('test'));
      const pid = child.pid!;
      manager.register(pid, 'echo test', child);
      expect(() => manager.register(pid, 'duplicate', child)).toThrow(ProcessAlreadyExistsError);
    });

    it('应该限制最大进程数', () => {
      for (let i = 0; i < 5; i++) {
        const child = spawn(getPlatformShell(), getEchoArgs(`test${i}`));
        const pid = child.pid!;
        if (pid) {
          manager.register(pid, `echo test${i}`, child);
        }
      }
      const extraChild = spawn(getPlatformShell(), getEchoArgs('extra'));
      const extraPid = extraChild.pid!;
      if (extraPid) {
        expect(() => manager.register(extraPid, 'extra', extraChild)).toThrow(MaxProcessesReachedError);
      }
    });
  });

  describe('进程查询', () => {
    it('应该正确获取进程状态', () => {
      const child = spawn(getPlatformShell(), getSleepArgs(1));
      const pid = child.pid!;
      manager.register(pid, 'sleep 1', child);
      const status = manager.getStatus(pid);
      expect(status.pid).toBe(pid);
      expect(status.status).toBe(PROCESS_STATUS_RUNNING);
      expect(status.command).toBe('sleep 1');
    });

    it('未找到进程应该抛出错误', () => {
      expect(() => manager.getStatus(99999)).toThrow(ProcessNotFoundError);
    });

    it('应该正确获取进程信息', () => {
      const child = spawn(getPlatformShell(), getEchoArgs('test'));
      const pid = child.pid!;
      manager.register(pid, 'echo test', child);
      const info = manager.getProcessInfo(pid);
      expect(info.pid).toBe(pid);
      expect(info.stdout).toBeDefined();
      expect(info.stderr).toBeDefined();
    });
  });

  describe('进程终止', () => {
    it('应该成功终止进程', async () => {
      const child = spawn(getPlatformShell(), getSleepArgs(10));
      const pid = child.pid!;
      manager.register(pid, 'sleep 10', child);
      await manager.terminate(pid);
      const status = manager.getStatus(pid);
      expect(status.status).toBe(PROCESS_STATUS_FAILED);
    });

    it('终止未找到的进程应该抛出错误', async () => {
      await expect(manager.terminate(99999)).rejects.toThrow(ProcessNotFoundError);
    });
  });

  describe('进程列表', () => {
    it('应该正确列出所有进程', () => {
      const child1 = spawn(getPlatformShell(), getEchoArgs('test1'));
      const child2 = spawn(getPlatformShell(), getEchoArgs('test2'));
      const pid1 = child1.pid!;
      const pid2 = child2.pid!;
      if (pid1 && pid2) {
        manager.register(pid1, 'echo test1', child1);
        manager.register(pid2, 'echo test2', child2);
        const list = manager.list();
        expect(list.length).toBe(2);
      }
    });
  });

  describe('清理功能', () => {
    it('应该清理已完成的进程', async () => {
      const child = spawn(getPlatformShell(), getEchoArgs('test'));
      const pid = child.pid!;
      manager.register(pid, 'echo test', child);
      // 等待进程完成
      await new Promise<void>((resolve) => {
        child.on('close', () => resolve());
      });
      manager.updateStatus(pid, { status: PROCESS_STATUS_COMPLETED });
      const count = manager.cleanupCompleted();
      expect(count).toBe(1);
      expect(manager.size()).toBe(0);
    });
  });
});