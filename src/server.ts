/**
 * HTTP 服务器
 * 提供 RESTful API 用于远程命令执行
 */

import express, { Express, Request, Response } from 'express';
import { ExecRequest, ExecResponse, ProcessInfo, HealthResponse } from './types';
import { CommandExecutor } from './executor';
import { ProcessManager } from './process-manager';
import { DEFAULT_HTTP_PORT, DEFAULT_MAX_PROCESSES, ProcessNotFoundError } from './constants';

/**
 * HTTP 服务器
 */
export class Server {
  private app: Express;
  private executor: CommandExecutor;
  private port: number;

  constructor(port: number = DEFAULT_HTTP_PORT, maxProcesses: number = DEFAULT_MAX_PROCESSES) {
    this.port = port;
    this.app = express();
    const processManager = new ProcessManager(maxProcesses);
    this.executor = new CommandExecutor(processManager);

    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * 设置中间件
   */
  private setupMiddleware(): void {
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
  }

  /**
   * 设置路由
   */
  private setupRoutes(): void {
    // 执行命令
    this.app.post('/exec', this.handleExec.bind(this));

    // 进程管理
    this.app.get('/process/:pid', this.handleGetProcessStatus.bind(this));
    this.app.get('/process/:pid/logs', this.handleGetProcessLogs.bind(this));
    this.app.delete('/process/:pid', this.handleDeleteProcess.bind(this));

    // 健康检查
    this.app.get('/health', this.handleHealth.bind(this));

    // 列出所有进程
    this.app.get('/processes', this.handleListProcesses.bind(this));
  }

  /**
   * 处理命令执行请求
   */
  private async handleExec(req: Request, res: Response): Promise<void> {
    try {
      const execReq: ExecRequest = req.body;

      if (!execReq.command) {
        res.status(400).json({ error: 'command is required' });
        return;
      }

      const response: ExecResponse = await this.executor.execute(execReq);
      res.json(response);
    } catch (err) {
      const error = err as Error;
      res.status(400).json({ error: error.message });
    }
  }

  /**
   * 获取进程状态
   */
  private handleGetProcessStatus(req: Request, res: Response): void {
    try {
      const pid = parseInt(req.params.pid, 10);
      if (isNaN(pid)) {
        res.status(400).json({ error: 'invalid PID' });
        return;
      }

      const status = this.executor.getProcessStatus(pid);
      res.json(status);
    } catch (err) {
      const error = err as Error;
      if (error instanceof ProcessNotFoundError) {
        res.status(404).json({ error: error.message });
      } else {
        res.status(500).json({ error: error.message });
      }
    }
  }

  /**
   * 获取进程日志
   */
  private handleGetProcessLogs(req: Request, res: Response): void {
    try {
      const pid = parseInt(req.params.pid, 10);
      if (isNaN(pid)) {
        res.status(400).json({ error: 'invalid PID' });
        return;
      }

      const info: ProcessInfo = this.executor.getProcessInfo(pid);
      res.json(info);
    } catch (err) {
      const error = err as Error;
      if (error instanceof ProcessNotFoundError) {
        res.status(404).json({ error: error.message });
      } else {
        res.status(500).json({ error: error.message });
      }
    }
  }

  /**
   * 终止进程
   */
  private async handleDeleteProcess(req: Request, res: Response): Promise<void> {
    try {
      const pid = parseInt(req.params.pid, 10);
      if (isNaN(pid)) {
        res.status(400).json({ error: 'invalid PID' });
        return;
      }

      await this.executor.terminateProcess(pid);
      res.json({
        status: 'success',
        message: `process ${pid} terminated`,
      });
    } catch (err) {
      const error = err as Error;
      if (error instanceof ProcessNotFoundError) {
        res.status(404).json({ error: error.message });
      } else {
        res.status(500).json({ error: error.message });
      }
    }
  }

  /**
   * 健康检查
   */
  private handleHealth(req: Request, res: Response): void {
    const response: HealthResponse = { status: 'healthy' };
    res.json(response);
  }

  /**
   * 列出所有进程
   */
  private handleListProcesses(req: Request, res: Response): void {
    const processes = this.executor.listProcesses();
    res.json(processes);
  }

  /**
   * 启动服务器
   */
  run(): void {
    this.app.listen(this.port, () => {
      console.log(`exec-guard server running on port ${this.port}`);
      console.log(`API endpoints:`);
      console.log(`  POST   /exec              Execute command`);
      console.log(`  GET    /process/:pid      Get process status`);
      console.log(`  GET    /process/:pid/logs Get process logs`);
      console.log(`  DELETE /process/:pid      Terminate process`);
      console.log(`  GET    /processes         List all processes`);
      console.log(`  GET    /health            Health check`);
    });
  }
}

/**
 * 创建并启动服务器
 */
export function createServer(port?: number, maxProcesses?: number): Server {
  return new Server(port, maxProcesses);
}