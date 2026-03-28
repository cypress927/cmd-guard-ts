/**
 * RingBuffer 单元测试
 */

import { RingBuffer, createRingBuffer } from '../src/ringbuf';
import { TRUNCATE_HEAD_BYTES, TRUNCATE_TAIL_BYTES, MAX_OUTPUT_BYTES } from '../src/constants';

describe('RingBuffer', () => {
  describe('基本功能', () => {
    it('应该正确创建 RingBuffer', () => {
      const rb = createRingBuffer();
      expect(rb.getHeadLength()).toBe(0);
      expect(rb.getTailLength()).toBe(0);
      expect(rb.getTotalWritten()).toBe(0);
    });

    it('应该正确写入小数据', () => {
      const rb = createRingBuffer();
      rb.write('hello');
      expect(rb.getTotalWritten()).toBe(5);
      expect(rb.toString()).toBe('hello');
    });

    it('应该正确写入 Buffer', () => {
      const rb = createRingBuffer();
      rb.write(Buffer.from('world'));
      expect(rb.toString()).toBe('world');
    });

    it('应该正确重置缓冲区', () => {
      const rb = createRingBuffer();
      rb.write('test data');
      rb.reset();
      expect(rb.getTotalWritten()).toBe(0);
      expect(rb.toString()).toBe('');
    });
  });

  describe('Head 缓冲区', () => {
    it('应该正确填充 Head 缓冲区', () => {
      const rb = createRingBuffer();
      const headData = 'a'.repeat(TRUNCATE_HEAD_BYTES);
      rb.write(headData);
      expect(rb.getHeadLength()).toBe(TRUNCATE_HEAD_BYTES);
      expect(rb.toString()).toBe(headData);
    });

    it('Head 满后应该开始写入 Tail', () => {
      const rb = createRingBuffer();
      const headData = 'a'.repeat(TRUNCATE_HEAD_BYTES);
      const tailData = 'b'.repeat(100);
      rb.write(headData + tailData);
      expect(rb.getHeadLength()).toBe(TRUNCATE_HEAD_BYTES);
      expect(rb.getTailLength()).toBe(100);
    });
  });

  describe('截断功能', () => {
    it('超过 8KB 应该被截断', () => {
      const rb = createRingBuffer();
      const largeData = 'x'.repeat(MAX_OUTPUT_BYTES + 5000);
      rb.write(largeData);
      expect(rb.isTruncated()).toBe(true);
      expect(rb.getTotalWritten()).toBe(MAX_OUTPUT_BYTES + 5000);
    });

    it('截断后应该包含截断提示', () => {
      const rb = createRingBuffer();
      const largeData = 'a'.repeat(MAX_OUTPUT_BYTES + 10000);
      rb.write(largeData);
      const result = rb.toString();
      expect(result).toContain('TRUNCATED');
    });

    it('应该保留 Head 和 Tail', () => {
      const rb = createRingBuffer();
      const headMarker = 'HEAD_START';
      const middleData = 'x'.repeat(MAX_OUTPUT_BYTES);
      const tailMarker = 'TAIL_END';
      rb.write(headMarker + middleData + tailMarker);
      const result = rb.toString();
      expect(result.startsWith(headMarker)).toBe(true);
      expect(result.endsWith(tailMarker)).toBe(true);
    });
  });

  describe('环形缓冲', () => {
    it('Tail 应该循环覆盖', () => {
      const rb = createRingBuffer();
      // 先填充 Head
      rb.write('a'.repeat(TRUNCATE_HEAD_BYTES));
      // 写入超过 Tail 大小的数据
      rb.write('b'.repeat(TRUNCATE_TAIL_BYTES * 2));
      // Tail 长度应该接近 TRUNCATE_TAIL_BYTES（允许边界误差）
      expect(rb.getTailLength()).toBeGreaterThanOrEqual(TRUNCATE_TAIL_BYTES - 1);
      expect(rb.getTailLength()).toBeLessThanOrEqual(TRUNCATE_TAIL_BYTES);
    });
  });

  describe('克隆功能', () => {
    it('应该正确克隆缓冲区', () => {
      const rb = createRingBuffer();
      rb.write('test content');
      const clone = rb.clone();
      expect(clone.toString()).toBe(rb.toString());
      expect(clone.getTotalWritten()).toBe(rb.getTotalWritten());
    });

    it('克隆后修改不影响原缓冲区', () => {
      const rb = createRingBuffer();
      rb.write('original');
      const clone = rb.clone();
      clone.write(' appended');
      expect(rb.toString()).toBe('original');
      expect(clone.toString()).toBe('original appended');
    });
  });

  describe('边界情况', () => {
    it('空数据写入应该正常处理', () => {
      const rb = createRingBuffer();
      rb.write('');
      expect(rb.getTotalWritten()).toBe(0);
    });

    it('多次写入应该正确累积', () => {
      const rb = createRingBuffer();
      rb.write('part1');
      rb.write('part2');
      rb.write('part3');
      expect(rb.toString()).toBe('part1part2part3');
    });
  });
});