import {
  Configuration,
  type ExecRequest,
  ExecutionApi,
  type Sandbox,
  SandboxesApi,
} from './api-client/index.js';
import {
  type CodeExecutionOptions,
  type CodeExecutionResult,
  CodeInterpreter,
} from './CodeInterpreter.js';
import { Commands } from './Commands.js';
import { FS } from './FS.js';
import { PTY } from './PTY.js';
import {
  type ExecStreamExit,
  type ExecStreamHandlers,
  PtySessionInfo,
  type SandboxOptions,
  type SandboxPublicURL,
} from './types.js';
import { nodeApiBaseURL } from './utils/nodeUrl.js';
import { wrapRequest } from './utils/runtime.js';

function configForNode(config: Configuration, nodeId?: string): Configuration {
  const basePath = nodeApiBaseURL(config.basePath, nodeId);
  if (basePath === config.basePath) return config;
  return new Configuration({
    basePath,
    fetchApi: config.fetchApi,
    middleware: config.middleware,
    queryParamsStringify: config.queryParamsStringify,
    username: config.username,
    password: config.password,
    apiKey: config.apiKey,
    accessToken: config.accessToken,
    headers: config.headers,
    credentials: config.credentials,
  });
}

export default class VRSandbox {
  public readonly id: string;
  public readonly name: string;
  public readonly image?: string;
  public readonly cpu: number;
  public readonly memMB: number;
  public readonly diskMB?: number;
  public readonly orgId: string;
  public readonly createdAt: Date;
  public readonly createdBy: string;
  public readonly status: string;
  public readonly envVars?: { [key: string]: string };
  public readonly region?: string;
  public readonly nodeId?: string;
  public autoSleep?: boolean;
  public readonly labels?: { [key: string]: string };
  /** Guest ports published through the public gateway. */
  public publishPorts?: number[];
  /** @deprecated Use `publishPorts`. */
  public ports?: number[];
  public readonly fs: FS;
  public readonly pty: PTY;
  public readonly interpreter: CodeInterpreter;
  public readonly commands: Commands;
  public readonly language: SandboxOptions['language'];

  private readonly config: Configuration;
  private readonly execApi: ExecutionApi;
  private readonly sandboxesApi: SandboxesApi;

  constructor(sandbox: Sandbox, config: Configuration) {
    if (!sandbox.id) {
      throw new Error('Sandbox ID is required');
    }
    if (!sandbox.name) {
      throw new Error('Sandbox name is required');
    }
    if (!sandbox.cpu) {
      throw new Error('Sandbox CPU is required');
    }
    if (!sandbox.memMB) {
      throw new Error('Sandbox memory is required');
    }
    if (!sandbox.orgId) {
      throw new Error('Sandbox organization ID is required');
    }
    if (!sandbox.createdAt) {
      throw new Error('Sandbox created at is required');
    }
    if (!sandbox.createdBy) {
      throw new Error('Sandbox created by is required');
    }
    if (!sandbox.status) {
      throw new Error('Sandbox status is required');
    }

    this.id = sandbox.id;
    this.name = sandbox.name;
    this.image = sandbox.image;
    this.cpu = sandbox.cpu;
    this.memMB = sandbox.memMB;
    this.diskMB = sandbox.diskMB;
    this.orgId = sandbox.orgId;
    this.createdAt = sandbox.createdAt;
    this.createdBy = sandbox.createdBy;
    this.status = sandbox.status;
    this.envVars = sandbox.envVars;
    this.region = sandbox.region;
    this.nodeId = sandbox.nodeId;
    this.autoSleep = sandbox.autoSleep;
    this.labels = sandbox.labels;
    this.publishPorts = sandbox.publishPorts;
    this.ports = sandbox.publishPorts;
    this.config = configForNode(config, sandbox.nodeId);
    this.fs = new FS(sandbox.id, this.config);
    this.pty = new PTY(sandbox.id, this.config);
    this.interpreter = new CodeInterpreter(sandbox.id, this.config);
    this.commands = new Commands(sandbox.id, this.config);
    this.execApi = new ExecutionApi(this.config);
    this.sandboxesApi = new SandboxesApi(this.config);
  }

  async remove() {
    await wrapRequest(
      this.sandboxesApi.deleteSandbox({
        id: this.id,
      }),
    );
  }

  async start() {
    await wrapRequest(
      this.sandboxesApi.startSandbox({
        id: this.id,
      }),
    );
  }

  /** Snapshot a running sandbox (`POST …/sleep`). */
  async sleep() {
    await wrapRequest(
      this.sandboxesApi.sleepSandbox({
        id: this.id,
      }),
    );
  }

  /** Restore a snapshotted sandbox (`POST …/wake`). */
  async wake() {
    await wrapRequest(
      this.sandboxesApi.wakeSandbox({
        id: this.id,
      }),
    );
  }

  /** Patch mutable fields (`PATCH …/sandboxes/{id}`). Currently `autoSleep` only. */
  async update(patch: { autoSleep?: boolean }) {
    const res = await wrapRequest(
      this.sandboxesApi.updateSandbox({
        id: this.id,
        updateSandboxRequest: patch,
      }),
    );
    if (res.data?.autoSleep !== undefined) {
      this.autoSleep = res.data.autoSleep;
    }
    return res;
  }

  /** Alias of `sleep()` (OpenAPI has no `/stop`). */
  async stop() {
    await this.sleep();
  }

  /** Alias of `sleep()`. */
  async pause() {
    await this.sleep();
  }

  /** Alias of `wake()`. */
  async resume() {
    await this.wake();
  }

  async info() {
    return this;
  }

  /**
   * Run a shell command and wait for it to finish (sync `POST .../exec`), or stream via handlers (`exec-stream`).
   * There is no `background` option on exec — use `sandbox.commands.run` for detached processes and PIDs.
   */
  async exec(execRequest: ExecRequest, handlers?: ExecStreamHandlers) {
    // If streaming handlers are provided, use streaming mode
    if (handlers?.onStdout || handlers?.onStderr || handlers?.onExit) {
      return await this._execStream(execRequest, handlers);
    }

    // Otherwise, use regular synchronous execution
    return await wrapRequest(
      this.execApi.execCommand({
        id: this.id,
        execRequest: execRequest,
      }),
    );
  }

  private async _execStream(
    execRequest: ExecRequest,
    handlers: ExecStreamHandlers = {},
  ): Promise<void> {
    const fetchApi = this.config.fetchApi ?? fetch;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };

    if (this.config.apiKey) {
      headers['X-API-Key'] = await this.config.apiKey('X-API-Key');
    }

    const url = `${this.config.basePath}/sandboxes/${this.id}/exec-stream`;
    const response = await fetchApi(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(execRequest),
      signal: handlers.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        text || `Exec stream failed with status ${response.status}`,
      );
    }

    if (!response.body) {
      throw new Error('Exec stream response has no body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const handleEvent = (event: string, data: string) => {
      if (event === 'stdout') {
        handlers.onStdout?.(data);
        return;
      }
      if (event === 'stderr') {
        handlers.onStderr?.(data);
        return;
      }
      if (event === 'exit') {
        try {
          const parsed = JSON.parse(data) as ExecStreamExit;
          handlers.onExit?.(parsed);
        } catch (err) {
          handlers.onError?.(err as Error);
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const lines = part.split('\n');
          let event = 'message';
          const dataLines: string[] = [];

          for (const line of lines) {
            if (line.startsWith('event:')) {
              event = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimEnd());
            }
          }

          const data = dataLines.join('\n');
          if (data) {
            handleEvent(event, data);
          }
        }
      }
    } catch (err) {
      handlers.onError?.(err as Error);
      throw err;
    }
  }

  async execStream(
    execRequest: ExecRequest,
    handlers: ExecStreamHandlers = {},
  ): Promise<void> {
    return this._execStream(execRequest, handlers);
  }

  async runCode(
    code: string,
    options?: CodeExecutionOptions,
  ): Promise<CodeExecutionResult> {
    return this.interpreter.runCode(code, options);
  }

  /** Replace the guest ports published through the public gateway. */
  async updatePublishPorts(publishPorts: number[]): Promise<void> {
    const fetchApi = this.config.fetchApi ?? fetch;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.config.apiKey) {
      headers['X-API-Key'] = await this.config.apiKey('X-API-Key');
    }

    const url = `${this.config.basePath}/sandboxes/${this.id}/publish-ports`;
    const response = await fetchApi(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ publishPorts }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        text || `Failed to update publish ports (status ${response.status})`,
      );
    }
    this.publishPorts = [...publishPorts];
    this.ports = [...publishPorts];
  }

  /** Publish an additional guest port through the public gateway. */
  async addPublishPort(port: number): Promise<void> {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new RangeError(`publish port out of range 1-65535: ${port}`);
    }
    const current = this.publishPorts ?? [];
    if (current.includes(port)) return;
    await this.updatePublishPorts([...current, port]);
  }

  /** Unpublish a guest port from the public gateway. */
  async removePublishPort(port: number): Promise<void> {
    const current = this.publishPorts ?? [];
    await this.updatePublishPorts(current.filter((p) => p !== port));
  }

  /** Public URLs for every port this sandbox publishes. */
  async getPublicUrls(): Promise<SandboxPublicURL[]> {
    const fetchApi = this.config.fetchApi ?? fetch;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.config.apiKey) {
      headers['X-API-Key'] = await this.config.apiKey('X-API-Key');
    }

    const url = `${this.config.basePath}/sandboxes/${this.id}/public-urls`;
    const response = await fetchApi(url, { method: 'GET', headers });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        text || `Failed to fetch public URLs (status ${response.status})`,
      );
    }

    const body = (await response.json()) as { data?: unknown };
    return normalizePublicUrls(body?.data);
  }

  /** Public URL for one published port, or `undefined` if not published. */
  async getPublicUrl(port: number): Promise<SandboxPublicURL | undefined> {
    const urls = await this.getPublicUrls();
    return urls.find((u) => u.port === port);
  }
}

function normalizePublicUrls(raw: unknown): SandboxPublicURL[] {
  if (!Array.isArray(raw)) return [];
  const out: SandboxPublicURL[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rawPort = (entry as { port?: unknown }).port;
    const port =
      typeof rawPort === 'number'
        ? rawPort
        : Number.parseInt(String(rawPort), 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
    const url = (entry as { url?: unknown }).url;
    if (typeof url !== 'string' || url.length === 0) continue;
    out.push({ port, url });
  }
  return out;
}
