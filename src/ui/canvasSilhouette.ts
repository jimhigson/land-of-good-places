/**
 * **What a drawing covers, recorded while it is drawn** — so a tap can ask "is
 * this the picture?" of the very fills that painted it, never of a box kept by
 * hand beside them.
 *
 * #794's third QA round: the park map's answer to "did she tap the castle?" was
 * a rectangle, the picture's "solid core", written down next to the drawing.
 * The castle's tower roofs and the hotel's canopy and flag were drawn outside
 * it, and taps there walked her out and round behind the building. Two
 * definitions of one thing, and the copy was found wrong by a child's finger.
 *
 * `recordSilhouette` hands the drawing a stand-in for the context. Every call
 * goes straight through to the real one, so what is painted is unchanged; as
 * each shape is filled or stroked, its path is kept, in the canvas's own
 * pixels. `contains` then asks the canvas's own `isPointInPath` and
 * `isPointInStroke` of those paths: the fill rule, line width and transform
 * each was painted with. A drawing added or redrawn tomorrow is hit-tested as
 * drawn, with nothing to keep in step.
 *
 * A drawing that changes the transform part-way through building a path is
 * recorded under the transform it is filled with. The map's art kit never
 * does; it draws each picture in one.
 */

export interface Silhouette {
  /**
   * Whether `(x, y)`, in the coordinates the drawing was made in, is on
   * anything it filled or stroked, or within `slop` of it.
   */
  contains(x: number, y: number, slop?: number): boolean;
}

interface Shape {
  /** In the canvas's own pixels. */
  readonly path: Path2D;
  readonly rule: CanvasFillRule;
  /** For a stroke, its line, in the canvas's own pixels. */
  readonly line: {
    readonly width: number;
    readonly cap: CanvasLineCap;
    readonly join: CanvasLineJoin;
    readonly miterLimit: number;
  } | null;
}

/** A picture drawn whole (`drawImage`): its own pixels' coverage, and how big it is. */
export interface CoveragePicture {
  readonly canvas: { readonly width: number; readonly height: number };
  /** 0 (nothing) to 255 (solid) at a picture pixel; 0 outside it. */
  alphaAt(x: number, y: number): number;
}

/**
 * **What a picture drawn whole covers**: its own pixels, wherever they are not
 * clear, at the rectangle (`left`, `top`, `width`, `height`, in the drawing's
 * coordinates) it was drawn into. The same answer {@link recordSilhouette}
 * gives for a drawing made of paths — asked of the paint itself — for a
 * picture that is an image, which a path recording cannot see.
 */
export function pictureSilhouette(
  picture: CoveragePicture,
  left: number,
  top: number,
  width: number,
  height: number,
): Silhouette {
  const sx = picture.canvas.width / Math.max(1e-9, width);
  const sy = picture.canvas.height / Math.max(1e-9, height);
  const paintedAt = (x: number, y: number): boolean => picture.alphaAt((x - left) * sx, (y - top) * sy) > 0;
  return {
    contains(x: number, y: number, slop = 0): boolean {
      if (paintedAt(x, y)) return true;
      if (slop <= 0) return false;
      // A ring of points `slop` out, and one halfway: a finger's reach, read
      // at the picture's own resolution or finer.
      const steps = Math.max(8, Math.ceil(2 * Math.PI * slop * Math.max(sx, sy)));
      for (const reach of [slop, slop / 2]) {
        for (let i = 0; i < steps; i += 1) {
          const angle = (i / steps) * Math.PI * 2;
          if (paintedAt(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)) return true;
        }
      }
      return false;
    },
  };
}

/** The calls that add to the current path, mirrored into the recording. */
const PATH_BUILDERS: ReadonlySet<string> = new Set([
  'moveTo',
  'lineTo',
  'closePath',
  'arc',
  'arcTo',
  'ellipse',
  'rect',
  'roundRect',
  'quadraticCurveTo',
  'bezierCurveTo',
]);

/** Calls that paint something no path describes, which a silhouette could not see. */
const UNRECORDABLE: ReadonlySet<string> = new Set(['fillText', 'strokeText', 'drawImage', 'putImageData']);

type Call = (...args: unknown[]) => unknown;

/**
 * Runs `draw` against `ctx` and answers what it covered. `draw` must paint
 * through the context it is handed.
 */
export function recordSilhouette(
  ctx: CanvasRenderingContext2D,
  draw: (recording: CanvasRenderingContext2D) => void,
): Silhouette {
  // From the drawing's coordinates to the canvas's pixels, as they stand now.
  const toCanvas = ctx.getTransform();
  const shapes: Shape[] = [];
  let current = new Path2D();

  const keep = (path: Path2D, rule: CanvasFillRule, stroked: boolean): void => {
    const m = ctx.getTransform();
    const kept = new Path2D();
    kept.addPath(path, m);
    shapes.push({
      path: kept,
      rule,
      line: stroked
        ? {
            width: ctx.lineWidth * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)),
            cap: ctx.lineCap,
            join: ctx.lineJoin,
            miterLimit: ctx.miterLimit,
          }
        : null,
    });
  };
  const rectangle = (x: number, y: number, w: number, h: number): Path2D => {
    const path = new Path2D();
    path.rect(x, y, w, h);
    return path;
  };

  const recording = new Proxy(ctx, {
    get(target, key) {
      switch (key) {
        case 'beginPath':
          return () => {
            current = new Path2D();
            target.beginPath();
          };
        case 'fill':
          return (first?: Path2D | CanvasFillRule, second?: CanvasFillRule) => {
            if (first instanceof Path2D) {
              keep(first, second ?? 'nonzero', false);
              target.fill(first, second);
            } else {
              keep(current, first ?? 'nonzero', false);
              target.fill(first);
            }
          };
        case 'stroke':
          return (path?: Path2D) => {
            keep(path ?? current, 'nonzero', true);
            if (path) target.stroke(path);
            else target.stroke();
          };
        case 'fillRect':
          return (x: number, y: number, w: number, h: number) => {
            keep(rectangle(x, y, w, h), 'nonzero', false);
            target.fillRect(x, y, w, h);
          };
        case 'strokeRect':
          return (x: number, y: number, w: number, h: number) => {
            keep(rectangle(x, y, w, h), 'nonzero', true);
            target.strokeRect(x, y, w, h);
          };
        default:
          break;
      }
      if (typeof key === 'string' && UNRECORDABLE.has(key)) {
        throw new Error(`recordSilhouette: ${key} paints something no path describes, so a tap could not find it`);
      }
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      const call = value as Call;
      if (typeof key === 'string' && PATH_BUILDERS.has(key)) {
        return (...args: unknown[]) => {
          (Reflect.get(current, key) as Call | undefined)?.apply(current, args);
          return call.apply(target, args);
        };
      }
      return call.bind(target);
    },
    set(target, key, value) {
      return Reflect.set(target, key, value, target);
    },
  });

  draw(recording);

  return {
    contains(x: number, y: number, slop = 0): boolean {
      const at = toCanvas.transformPoint({ x, y });
      // `slop` is in the drawing's units; a stroke that wide round each shape
      // reaches that far out of it.
      const reach = 2 * slop * Math.sqrt(Math.abs(toCanvas.a * toCanvas.d - toCanvas.b * toCanvas.c));
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        return shapes.some((shape) => {
          if (shape.line) {
            ctx.lineWidth = shape.line.width + reach;
            ctx.lineCap = shape.line.cap;
            ctx.lineJoin = shape.line.join;
            ctx.miterLimit = shape.line.miterLimit;
            return ctx.isPointInStroke(shape.path, at.x, at.y);
          }
          if (ctx.isPointInPath(shape.path, at.x, at.y, shape.rule)) return true;
          if (reach <= 0) return false;
          ctx.lineWidth = reach;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          return ctx.isPointInStroke(shape.path, at.x, at.y);
        });
      } finally {
        ctx.restore();
      }
    },
  };
}
