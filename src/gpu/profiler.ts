// GPU 패스별 시간 측정 (WebGPU timestamp-query). 기기가 지원하지 않으면 아무것도 하지 않는다.
//  render 한 번 = begin() → 패스마다 pass(label) 을 timestampWrites 로 넘김 → end(encoder) → submit 뒤 collect()
//  결과 읽기(mapAsync)가 끝나기 전 프레임은 측정을 건너뛴다(읽는 중인 버퍼에 복사할 수 없음).

export interface GpuTimings {
  /** 패스별 ms (같은 이름은 합산, 예: 스포트 그림자 여러 장) */
  passes: Record<string, number>;
  /** 패스 시간 합 (ms) */
  sum: number;
  /** 첫 패스 시작 ~ 마지막 패스 끝 (ms) */
  span: number;
}

const MAX_PASSES = 32;

export class GpuProfiler {
  readonly supported: boolean;
  last: GpuTimings | null = null;
  private querySet?: GPUQuerySet;
  private resolveBuf?: GPUBuffer;
  private readBuf?: GPUBuffer;
  private labels: string[] = [];
  private pendingLabels: string[] | null = null;
  private busy = false;
  private reading: Promise<GpuTimings | null> | null = null;

  constructor(private device: GPUDevice) {
    this.supported = device.features.has("timestamp-query");
    if (!this.supported) return;
    this.querySet = device.createQuerySet({ type: "timestamp", count: MAX_PASSES * 2 });
    this.resolveBuf = device.createBuffer({ label: "ts resolve", size: MAX_PASSES * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.readBuf = device.createBuffer({ label: "ts read", size: MAX_PASSES * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  begin() {
    this.labels = [];
  }

  /** 패스 descriptor 의 timestampWrites 로 넘긴다 */
  pass(label: string): GPURenderPassTimestampWrites | undefined {
    if (!this.supported || this.busy || this.labels.length >= MAX_PASSES) return undefined;
    const i = this.labels.length;
    this.labels.push(label);
    return { querySet: this.querySet!, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
  }

  end(enc: GPUCommandEncoder) {
    if (!this.supported || this.busy || !this.labels.length) return;
    const n = this.labels.length * 2;
    enc.resolveQuerySet(this.querySet!, 0, n, this.resolveBuf!, 0);
    enc.copyBufferToBuffer(this.resolveBuf!, 0, this.readBuf!, 0, n * 8);
    this.pendingLabels = this.labels.slice();
  }

  /** submit 뒤에 호출. 이번 프레임 측정값을 읽는다 (없으면 null) */
  collect(): Promise<GpuTimings | null> {
    const labels = this.pendingLabels;
    if (!labels || this.busy) return this.reading ?? Promise.resolve(null);
    this.pendingLabels = null;
    this.busy = true;
    const buf = this.readBuf!;
    this.reading = buf
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const t = new BigUint64Array(buf.getMappedRange().slice(0, labels.length * 16));
        buf.unmap();
        const passes: Record<string, number> = {};
        let sum = 0;
        let first = Infinity;
        let last = -Infinity;
        labels.forEach((l, i) => {
          const b = Number(t[i * 2]);
          const e = Number(t[i * 2 + 1]);
          if (!(e >= b) || b === 0) return;
          const ms = (e - b) / 1e6;
          passes[l] = (passes[l] ?? 0) + ms;
          sum += ms;
          first = Math.min(first, b);
          last = Math.max(last, e);
        });
        this.last = { passes, sum, span: last > first ? (last - first) / 1e6 : sum };
        return this.last;
      })
      .catch(() => null)
      .finally(() => {
        this.busy = false;
        this.reading = null;
      });
    return this.reading;
  }

  destroy() {
    this.querySet?.destroy();
    this.resolveBuf?.destroy();
    this.readBuf?.destroy();
  }
}
