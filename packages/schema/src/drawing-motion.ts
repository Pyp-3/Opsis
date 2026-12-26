import { z } from 'zod';

const offset = z.number().finite().min(-100_000).max(100_000);
const keyframe = z
  .object({
    time: z.number().finite().min(0).max(120),
    x: offset.optional(),
    y: offset.optional(),
    rotation: z.number().finite().min(-36_000).max(36_000).optional(),
    scale: z.number().finite().min(0.01).max(20).optional(),
    opacity: z.number().finite().min(0).max(1).optional(),
    easing: z.enum(['linear', 'smooth', 'hold']).optional(),
  })
  .strict();

export type DrawingKeyframe = z.infer<typeof keyframe>;
export const DrawingMotionSchema = z
  .object({
    keyframes: z.array(keyframe).min(1).max(32),
    /** Offset from the center of the drawing, so moving it keeps its pivot. */
    pivot: z.tuple([offset, offset]).optional(),
  })
  .strict()
  .superRefine(({ keyframes }, context) => {
    for (let i = 1; i < keyframes.length; i++) {
      if (keyframes[i]!.time <= keyframes[i - 1]!.time)
        context.addIssue({
          code: 'custom',
          path: ['keyframes', i, 'time'],
          message: 'Keyframe times must increase strictly.',
        });
    }
    if (keyframes.at(-1)?.time === 0)
      context.addIssue({
        code: 'custom',
        path: ['keyframes'],
        message: 'Include a keyframe after time zero.',
      });
  });
export type DrawingMotion = z.infer<typeof DrawingMotionSchema>;

/** A pose is relative to the authored drawing. Missing properties keep
 * their previous value. Angles are unwrapped so a whole turn stays visible. */
export function drawingPose(motion: DrawingMotion, seconds: number) {
  let time = 0;
  const pose = { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 };
  for (const frame of motion.keyframes) {
    const reached = frame.time <= seconds;
    const t = reached ? 1 : Math.max(0, seconds - time) / (frame.time - time);
    const weight =
      frame.easing === 'smooth' ? t * t * (3 - 2 * t) : frame.easing === 'hold' && !reached ? 0 : t;
    for (const key of ['x', 'y', 'rotation', 'scale', 'opacity'] as const) {
      const value = frame[key];
      if (value !== undefined)
        pose[key] = reached ? value : pose[key] + weight * (value - pose[key]);
    }
    if (!reached) break;
    time = frame.time;
  }
  return pose;
}
