import {
  drawingPose,
  type AgentDrawing,
  type BoardGraph,
  type BoardRequest,
  type BoardTurn,
} from '@opsis/schema';

const animation =
  /\b(?:animat(?:e|es|ed|ing|ions?)|key[ -]?frames?|in motion|bouncing ball|ball bouncing)\b/i;
const retime =
  /\b(?:slow(?:er)?|faster|speed up|half speed|retime|duration|twice as (?:fast|slow|long))\b/i;

function timedMovement(prompt: string) {
  return (
    /\b(?:move|travel|slide|bounce|rotate|spin|fade|grow|shrink|swing)\b/i.test(prompt) &&
    /\d\s*(?:s|secs?|seconds?)\b|\b(?:playback|play the process)\b/i.test(prompt)
  );
}

function requestsGraph(prompt: string) {
  const subject = prompt.replace(
    /\b(?:without|no) (?:a |any )?(?:flow[ -]?chart|graph|nodes?|concepts?)\b/gi,
    '',
  );
  return /\b(?:flow[ -]?chart|sequence diagram|decision tree|concepts?|nodes?|graph)\b/i.test(
    subject,
  );
}

/** Keep 3D mechanics and narrated process playback available. Only require motion on
 * the drawing layer for an animation request with a clear 2D subject. */
export function drawingMotionFor({ prompt, board, focus, modelBase }: BoardRequest) {
  const active = board?.drawings?.some((d) => d.motion) || focus?.drawings.some((d) => d.motion);
  const twoD = /\b2[ -]?d\b/i.test(prompt);
  const drawing = twoD || /\b(?:drawings?|sketch(?:es)?|illustration|sprites?)\b/i.test(prompt);
  const requested =
    animation.test(prompt) || timedMovement(prompt) || (active && retime.test(prompt));
  if (!requested && !active) return 'none';
  if (
    (!twoD && /\b(?:3[ -]?d|cad)\b/i.test(prompt)) ||
    (!drawing &&
      /\b(?:model|joint|hinge|motor|mechanism|town|traffic|bounce test|drop test|restitution)\b/i.test(
        prompt,
      ))
  )
    return 'none';
  if (
    !requested ||
    /\b(?:without (?:any )?animation|no animation|do not animate|don['’]t animate|(?:remove|stop|disable|keep|preserve) (?:the )?(?:existing )?animation)\b/i.test(
      prompt,
    ) ||
    (/\b(?:static|still image|explain)\b/i.test(prompt) && !/\banimate\b/i.test(prompt))
  )
    return active ? 'optional' : 'none';
  if (drawing || focus) return 'required';
  if (requestsGraph(prompt)) return 'optional';
  if (active || board?.drawings?.length) return 'required';
  if (
    board?.nodes.length ||
    modelBase?.parts.length ||
    modelBase?.town ||
    /\b(?:process|steps?|network|email|dns)\b/i.test(prompt)
  )
    return 'optional';
  return 'required';
}

export const animationRepair =
  'Return a 2D animation with changing motion.keyframes on the requested drawings. Use focusEdits.update for reader selections and sketchEdits.put for your existing shapes. Add no concepts or connections unless explicitly requested.';

function changesPose(drawing: AgentDrawing) {
  const { motion } = drawing;
  if (!motion) return false;
  const start = drawingPose(motion, 0);
  return motion.keyframes.some((frame) => {
    const pose = drawingPose(motion, frame.time);
    return (
      pose.x !== start.x ||
      pose.y !== start.y ||
      pose.rotation !== start.rotation ||
      pose.scale !== start.scale ||
      pose.opacity !== start.opacity
    );
  });
}

/** Check the resolved sketch, including the two distinct edit paths. A static copy
 * or an unchanged animation elsewhere cannot fulfill "animate the selection". */
export function validateDrawingAnimation(input: BoardRequest, graph: BoardGraph, turn: BoardTurn) {
  if (
    !requestsGraph(input.prompt) &&
    (graph.nodes.some((node) => !input.board?.nodes.some((old) => old.id === node.id)) ||
      graph.edges.some((edge) => !input.board?.edges.some((old) => old.id === edge.id)))
  )
    throw new Error(animationRepair);
  // A valid rotation elsewhere must not mask a no-op title fade. Opacity
  // starts at one, so a single key ending at one never reveals anything.
  if (
    /\bfade (?:in (?:a |the )?(?:short )?(?:title|label)|(?:a |the )?(?:short )?(?:title|label) in)\b/i.test(
      input.prompt,
    ) &&
    !/\b(?:never|not|don['’]t|without) fade\b/i.test(input.prompt)
  ) {
    const marks = [...(turn.focusEdits?.update ?? []), ...(graph.drawings ?? [])];
    if (
      !marks.some(({ shape, motion }) => {
        if (shape !== 'text' || !motion) return false;
        const start = drawingPose(motion, 0).opacity;
        return motion.keyframes.some((key) => key.opacity !== undefined && key.opacity > start);
      })
    )
      throw new Error(
        'Fade the title in using motion.keyframes with opacity 0 at time 0 and opacity 1 at the requested time.',
      );
  }
  const changed = (item: AgentDrawing, before: readonly AgentDrawing[] = []) =>
    changesPose(item) &&
    JSON.stringify(item.motion) !==
      JSON.stringify(before.find((old) => old.id === item.id)?.motion);
  if (turn.focusEdits?.update.some((item) => changed(item, input.focus?.drawings))) return;
  const focused = input.focus?.drawings.length || input.focus?.sketchIds?.length;
  if (
    graph.drawings?.some(
      (item) =>
        (!focused || input.focus?.sketchIds?.includes(item.id)) &&
        changed(item, input.board?.drawings),
    )
  )
    return;
  throw new Error(animationRepair);
}
