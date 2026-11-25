const NEWTON_ITERATIONS = 4;
const NEWTON_MIN_SLOPE = 0.001;
const SUBDIVISION_PRECISION = 0.0000001;
const SUBDIVISION_MAX_ITERATIONS = 10;
const SPLINE_TABLE_SIZE = 11;
const SAMPLE_STEP_SIZE = 1.0 / (SPLINE_TABLE_SIZE - 1.0);
const HAS_FLOAT32 = typeof Float32Array === 'function';

export type EasingFn = (input: number) => number;

function calcA(a1: number, a2: number): number {
  return 1.0 - 3.0 * a2 + 3.0 * a1;
}

function calcB(a1: number, a2: number): number {
  return 3.0 * a2 - 6.0 * a1;
}

function calcC(a1: number): number {
  return 3.0 * a1;
}

function calcBezier(t: number, a1: number, a2: number): number {
  return ((calcA(a1, a2) * t + calcB(a1, a2)) * t + calcC(a1)) * t;
}

function getSlope(t: number, a1: number, a2: number): number {
  return 3.0 * calcA(a1, a2) * t * t + 2.0 * calcB(a1, a2) * t + calcC(a1);
}

function binarySubdivide(x: number, a: number, b: number, mX1: number, mX2: number): number {
  let currentX = 0;
  let currentT = 0;
  let i = 0;
  let low = a;
  let high = b;
  do {
    currentT = low + (high - low) / 2.0;
    currentX = calcBezier(currentT, mX1, mX2) - x;
    if (currentX > 0.0) {
      high = currentT;
    } else {
      low = currentT;
    }
  } while (Math.abs(currentX) > SUBDIVISION_PRECISION && ++i < SUBDIVISION_MAX_ITERATIONS);
  return currentT;
}

function newtonRaphsonIterate(x: number, guessT: number, mX1: number, mX2: number): number {
  let t = guessT;
  for (let i = 0; i < NEWTON_ITERATIONS; ++i) {
    const slope = getSlope(t, mX1, mX2);
    if (slope === 0.0) return t;
    const currentX = calcBezier(t, mX1, mX2) - x;
    t -= currentX / slope;
  }
  return t;
}

export default function bezierEasing(mX1: number, mY1: number, mX2: number, mY2: number): EasingFn {
  if (mX1 === mY1 && mX2 === mY2) {
    return (x: number) => x;
  }

  const samples = HAS_FLOAT32 ? new Float32Array(SPLINE_TABLE_SIZE) : new Array<number>(SPLINE_TABLE_SIZE);
  for (let i = 0; i < SPLINE_TABLE_SIZE; ++i) {
    samples[i] = calcBezier(i * SAMPLE_STEP_SIZE, mX1, mX2);
  }

  const getTForX = (x: number) => {
    let intervalStart = 0.0;
    let currentSample = 1;
    const lastSample = SPLINE_TABLE_SIZE - 1;
    for (; currentSample !== lastSample && samples[currentSample] <= x; ++currentSample) {
      intervalStart += SAMPLE_STEP_SIZE;
    }
    --currentSample;
    const denom = samples[currentSample + 1] - samples[currentSample] || 1e-6;
    const dist = (x - samples[currentSample]) / denom;
    const guess = intervalStart + dist * SAMPLE_STEP_SIZE;
    const slope = getSlope(guess, mX1, mX2);
    if (slope >= NEWTON_MIN_SLOPE) {
      return newtonRaphsonIterate(x, guess, mX1, mX2);
    }
    if (slope === 0.0) {
      return guess;
    }
    return binarySubdivide(x, intervalStart, intervalStart + SAMPLE_STEP_SIZE, mX1, mX2);
  };

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return calcBezier(getTForX(x), mY1, mY2);
  };
}
