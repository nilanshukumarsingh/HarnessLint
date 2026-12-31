import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import axios from 'axios';
import FormData from 'form-data';
import * as fs from 'fs';
import * as path from 'path';

export interface StoredInspection {
  id: string;
  timestamp: string;
  source: string;
  product: string;
  status: 'PASS' | 'FAIL';
  backend: string;
  algorithm: string;
  route: string[];
  expectedRoute: string[];
  violationCount: number;
  violations: any[];
  inferenceMs: number;
  apiLatencyMs: number;
  graphStats: any;
  timings: any;
}

@Injectable()
export class InspectionService {
  private readonly logger = new Logger(InspectionService.name);
  private readonly visionUrl =
    process.env.VISION_SERVICE_URL ?? 'http://localhost:8001';
  private readonly rootDir = path.resolve(__dirname, '..', '..', '..');
  private readonly history: Map<string, any> = new Map();
  private readonly historyOrder: string[] = [];
  private readonly maxHistory = 50;

  async getHealth() {
    let visionHealth: any = { status: 'unreachable' };
    try {
      const res = await axios.get(`${this.visionUrl}/health`, { timeout: 3000 });
      visionHealth = res.data;
    } catch (err) {
      this.logger.warn(`Vision service health check failed: ${(err as Error).message}`);
    }
    return {
      status: 'ok',
      service: 'harnesslint-api',
      visionUrl: this.visionUrl,
      vision: visionHealth,
      storedInspections: this.history.size,
      timestamp: new Date().toISOString(),
    };
  }

  async listConfigs() {
    try {
      const res = await axios.get(`${this.visionUrl}/configs`, { timeout: 5000 });
      return res.data;
    } catch {
      const cfgPath = path.join(this.rootDir, 'configs', 'harness-v1.json');
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        return [{ id: 'harness-v1', ...parsed }];
      }
      return [];
    }
  }

  async listDemos() {
    try {
      const res = await axios.get(`${this.visionUrl}/demos`, { timeout: 5000 });
      return res.data;
    } catch {
      const demoDir = path.join(this.rootDir, 'demo');
      if (!fs.existsSync(demoDir)) return [];
      return fs
        .readdirSync(demoDir)
        .filter((f) => /\.(png|jpe?g)$/i.test(f))
        .map((f) => ({ id: path.parse(f).name, filename: f }));
    }
  }

  async getBenchmarks() {
    const metricsPath = path.join(this.rootDir, 'results', 'metrics.json');
    const csvPath = path.join(this.rootDir, 'results', 'benchmarks.csv');
    let metrics: any = null;
    let benchmarksCsv: string | null = null;

    if (fs.existsSync(metricsPath)) {
      metrics = JSON.parse(fs.readFileSync(metricsPath, 'utf-8'));
    }
    if (fs.existsSync(csvPath)) {
      benchmarksCsv = fs.readFileSync(csvPath, 'utf-8');
    }

    return {
      hasResults: Boolean(metrics),
      metrics,
      benchmarksCsv,
    };
  }

  async inspect(
    file: Express.Multer.File | undefined,
    demoId: string | undefined,
    configId = 'harness-v1',
    algorithm = 'BFS',
  ) {
    const started = performance.now();
    const form = new FormData();

    if (file) {
      form.append('file', file.buffer, {
        filename: file.originalname || 'upload.png',
        contentType: file.mimetype || 'image/png',
      });
    } else if (demoId) {
      form.append('demo_id', demoId);
    } else {
      throw new HttpException(
        'Provide either an uploaded image file or demo_id.',
        HttpStatus.BAD_REQUEST,
      );
    }

    form.append('config_id', configId);
    form.append('algorithm', algorithm);

    try {
      const response = await axios.post(`${this.visionUrl}/inspect`, form, {
        headers: form.getHeaders(),
        maxContentLength: 25 * 1024 * 1024,
        maxBodyLength: 25 * 1024 * 1024,
        timeout: 30000,
      });

      const apiLatencyMs = Number((performance.now() - started).toFixed(2));
      const payload = {
        ...response.data,
        apiLatencyMs,
        source: file ? file.originalname : `demo:${demoId}`,
        timestamp: new Date().toISOString(),
      };

      const id = payload.inspection_id;
      this.history.set(id, payload);
      this.historyOrder.unshift(id);
      if (this.historyOrder.length > this.maxHistory) {
        const evicted = this.historyOrder.pop();
        if (evicted) this.history.delete(evicted);
      }

      return payload;
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ?? err?.message ?? 'Vision service error';
      this.logger.error(`Inspection failed: ${detail}`);
      throw new HttpException(
        { message: 'Vision service request failed', detail },
        err?.response?.status ?? HttpStatus.BAD_GATEWAY,
      );
    }
  }

  listHistory(): StoredInspection[] {
    return this.historyOrder
      .map((id) => this.history.get(id))
      .filter(Boolean)
      .map((item) => ({
        id: item.inspection_id,
        timestamp: item.timestamp,
        source: item.source,
        product: item.product,
        status: item.status,
        backend: item.backend,
        algorithm: item.algorithm,
        route: item.route,
        expectedRoute: item.expectedRoute,
        violationCount: item.violations?.length ?? 0,
        violations: item.violations ?? [],
        inferenceMs: item.inferenceMs,
        apiLatencyMs: item.apiLatencyMs,
        graphStats: item.graphStats,
        timings: item.timings,
      }));
  }

  getById(id: string) {
    const item = this.history.get(id);
    if (!item) {
      throw new HttpException(`Inspection '${id}' not found.`, HttpStatus.NOT_FOUND);
    }
    return item;
  }
}
