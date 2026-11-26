export interface BlobData {
  segmentsCount: number;
  minScale: number;
  minRadius: number;
  maxRadius: number;
  speedScale: number;
  alpha: number;
  minSpeed?: number;
  maxSpeed?: number;
}

const K_RATE_LIMIT_F = 1000 / 60;
const K_RATE_LIMIT = Math.round(K_RATE_LIMIT_F);
const K_MIN_SPEED = 0.8;
const K_MAX_SPEED = 8.2;
const K_MIN_SEGMENT_SPEED = 0.017;
const K_SEGMENT_SPEED_DIFF = 0.003;

function randomAdditional(): number {
  return Math.floor(Math.random() * 100) / 100;
}

class ContinuousValue {
  private duration: number;
  private to = 0;
  private cur = 0;
  private delta = 0;

  constructor(duration: number) {
    this.duration = Math.max(1, duration);
  }

  start(to: number, duration?: number): void {
    const d = duration !== undefined ? Math.max(1, duration) : this.duration;
    this.to = to;
    this.delta = (this.to - this.cur) / d;
  }

  reset(): void {
    this.to = 0;
    this.cur = 0;
    this.delta = 0;
  }

  current(): number {
    return this.cur;
  }

  update(dt: number): void {
    if (this.to !== this.cur) {
      this.cur += this.delta * dt;
      if (this.to !== this.cur && (this.delta > 0) === (this.cur > this.to)) {
        this.cur = this.to;
      }
    }
  }
}

interface RadialSegment {
  progress: number;
  speed: number;
  radiusCurrent: number;
  radiusNext: number;
  angleCurrent: number;
  angleNext: number;
}

function rotatePoint(x: number, y: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [x * cos - y * sin, x * sin + y * cos];
}

class RadialBlob {
  private readonly segmentsCount: number;
  private readonly minSpeed: number;
  private readonly maxSpeed: number;
  private readonly segmentLength: number;
  private readonly minScale: number;
  private readonly segmentAngle: number;
  private readonly angleDiff: number;
  private minRadius = 0;
  private maxRadius = 0;
  private scale = 0;
  private readonly segments: RadialSegment[];

  constructor(segmentsCount: number, minScale: number, minSpeed = 0, maxSpeed = 0) {
    this.segmentsCount = segmentsCount;
    this.minSpeed = minSpeed || K_MIN_SPEED;
    this.maxSpeed = maxSpeed || K_MAX_SPEED;
    this.segmentLength = (4.0 / 3.0) * Math.tan(Math.PI / (2 * segmentsCount));
    this.minScale = minScale;
    this.segmentAngle = 360 / segmentsCount;
    this.angleDiff = this.segmentAngle * 0.05;
    this.segments = Array.from({ length: segmentsCount }, () => ({
      progress: 0,
      speed: 0,
      radiusCurrent: 0,
      radiusNext: 0,
      angleCurrent: 0,
      angleNext: 0,
    }));
  }

  setRadiuses(min: number, max: number): void {
    this.minRadius = min;
    this.maxRadius = max;
  }

  generateBlob(): void {
    for (let i = 0; i < this.segmentsCount; i++) {
      this.generateSingleValues(i);
      this.generateTwoValues(i);
      this.generateTwoValues(i);
    }
  }

  private generateSingleValues(i: number): void {
    const seg = this.segments[i];
    seg.progress = 0;
    seg.speed = K_MIN_SEGMENT_SPEED + K_SEGMENT_SPEED_DIFF * Math.abs(randomAdditional());
  }

  private generateTwoValues(i: number): void {
    const seg = this.segments[i];
    const radDiff = this.maxRadius - this.minRadius;
    seg.angleCurrent = seg.angleNext;
    seg.angleNext = this.segmentAngle * i + randomAdditional() * this.angleDiff;
    seg.radiusCurrent = seg.radiusNext;
    seg.radiusNext = this.minRadius + Math.abs(randomAdditional()) * radDiff;
  }

  update(level: number, speedScale: number, rate: number): void {
    this.scale = level;
    for (let i = 0; i < this.segmentsCount; i++) {
      const seg = this.segments[i];
      seg.progress += (this.minSpeed + level * this.maxSpeed * speedScale) * seg.speed * rate;
      if (seg.progress >= 1) {
        this.generateSingleValues(i);
        this.generateTwoValues(i);
      }
    }
  }

  paint(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    fillStyle: string,
    alpha: number,
    outerScale = 1
  ): void {
    const scale = (this.minScale + (1 - this.minScale) * this.scale) * outerScale;
    if (scale <= 0) return;

    ctx.save();
    ctx.translate(cx, cy);
    if (scale !== 1) {
      ctx.scale(scale, scale);
    }
    ctx.globalAlpha = ctx.globalAlpha * alpha;
    ctx.beginPath();

    const n = this.segmentsCount;
    for (let i = 0; i < n; i++) {
      const seg = this.segments[i];
      const nextSeg = this.segments[i + 1 < n ? i + 1 : 0];
      const p = seg.progress;
      const pNext = nextSeg.progress;

      const r1 = seg.radiusCurrent * (1 - p) + seg.radiusNext * p;
      const r2 = nextSeg.radiusCurrent * (1 - pNext) + nextSeg.radiusNext * pNext;
      const angle1 = seg.angleCurrent * (1 - p) + seg.angleNext * p;
      const angle2 = nextSeg.angleCurrent * (1 - pNext) + nextSeg.angleNext * pNext;

      const l = this.segmentLength * (Math.min(r1, r2) + (Math.max(r1, r2) - Math.min(r1, r2)) / 2);

      const [sx1, sy1] = rotatePoint(0, -r1, angle1);
      const [sx2, sy2] = rotatePoint(l, -r1, angle1);
      const [ex1, ey1] = rotatePoint(0, -r2, angle2);
      const [ex2, ey2] = rotatePoint(-l, -r2, angle2);

      if (i === 0) {
        ctx.moveTo(sx1, sy1);
      }
      ctx.bezierCurveTo(sx2, sy2, ex2, ey2, ex1, ey1);
    }

    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.restore();
  }
}

export class TDesktopBlobs {
  private readonly maxLevel: number;
  private readonly blobDatas: BlobData[];
  private readonly blobs: RadialBlob[] = [];
  private readonly levelValue: ContinuousValue;

  constructor(blobDatas: BlobData[], levelDuration: number, maxLevel: number) {
    this.maxLevel = maxLevel;
    this.blobDatas = blobDatas;
    this.levelValue = new ContinuousValue(levelDuration);

    for (const data of this.blobDatas) {
      const blob = new RadialBlob(
        data.segmentsCount,
        data.minScale,
        data.minSpeed || 0,
        data.maxSpeed || 0
      );
      blob.setRadiuses(data.minRadius, data.maxRadius);
      blob.generateBlob();
      this.blobs.push(blob);
    }
  }

  setLevel(value: number): void {
    const to = Math.min(this.maxLevel, Math.max(0, value)) / this.maxLevel;
    this.levelValue.start(to);
  }

  resetLevel(): void {
    this.levelValue.reset();
  }

  currentLevel(): number {
    return this.levelValue.current();
  }

  updateLevel(dt: number): void {
    const clampedDt = Math.max(0, dt);
    const limitedDt = clampedDt > 20 ? K_RATE_LIMIT : clampedDt;
    this.levelValue.update(limitedDt);

    const level = this.levelValue.current();
    const rate = limitedDt / K_RATE_LIMIT_F;
    for (let i = 0; i < this.blobs.length; i++) {
      this.blobs[i].update(level, this.blobDatas[i].speedScale, rate);
    }
  }

  paint(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    fillStyle: string,
    outerScale = 1
  ): void {
    for (let i = 0; i < this.blobs.length; i++) {
      this.blobs[i].paint(ctx, cx, cy, fillStyle, this.blobDatas[i].alpha, outerScale);
    }
  }
}
