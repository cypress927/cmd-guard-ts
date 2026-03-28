/**
 * exec-guard - AI Agent Command Execution Module
 * 主入口文件
 */

import { Server, createServer } from './server';
import { runCLI, printUsage } from './cli';
import { DEFAULT_HTTP_PORT, DEFAULT_MAX_PROCESSES } from './constants';

// 导出核心模块
export { RingBuffer, createRingBuffer } from './ringbuf';
export { CommandExecutor } from './executor';
export { ProcessManager } from './process-manager';
export { buildCommand, validateWorkingDir, killProcess, getShellCommand, getPlatform } from './platform';
export { Server, createServer } from './server';
export { runCLI, printUsage } from './cli';

// 导出类型
export * from './types';

// 导出常量
export * from './constants';

/**
 * 解析命令行参数
 */
function parseArgs(): { server: boolean; port: number; maxProcesses: number; help: boolean } {
  const args = process.argv.slice(2);

  let server = false;
  let port = DEFAULT_HTTP_PORT;
  let maxProcesses = DEFAULT_MAX_PROCESSES;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '--server') {
      server = true;
    } else if (arg === '--port') {
      const nextArg = args[i + 1];
      if (nextArg) {
        port = parseInt(nextArg, 10);
        i++;
      }
    } else if (arg === '--max-processes') {
      const nextArg = args[i + 1];
      if (nextArg) {
        maxProcesses = parseInt(nextArg, 10);
        i++;
      }
    }
  }

  return { server, port, maxProcesses, help };
}

/**
 * 主函数
 */
async function main(): Promise<void> {
  const { server, port, maxProcesses, help } = parseArgs();

  if (help) {
    printUsage();
    return;
  }

  if (server) {
    // HTTP 服务器模式
    const srv = createServer(port, maxProcesses);
    srv.run();
  } else {
    // CLI 模式
    await runCLI();
  }
}

// 运行主函数
main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});