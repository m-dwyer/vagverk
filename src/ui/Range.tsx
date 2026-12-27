export function Range(props: {
  id: string;
  name?: string;
  label?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  origin?: number;
  onInput: (v: number) => void;
  onChange?: () => void;
  onDblClick?: () => void;
  class?: string;
}) {
  // The lit part of the track runs between the origin and the value, both as 0..1.
  const position = () => (props.value - props.min) / (props.max - props.min);
  const origin = () => props.origin ?? 0;

  return (
    <input
      class={['range', props.class]}
      type="range"
      id={props.id}
      name={props.name ?? props.id}
      aria-label={props.label}
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      style={{
        '--a': String(Math.min(position(), origin())),
        '--b': String(Math.max(position(), origin())),
        // From the left edge the fill has to cover the half thumb too, or a stub stays unlit.
        '--start':
          origin() === 0 ? '0px' : 'calc(var(--thumb-w) / 2 + var(--a) * (100% - var(--thumb-w)))',
      }}
      onInput={(e) => props.onInput(e.currentTarget.valueAsNumber)}
      onChange={() => props.onChange?.()}
      onDblClick={() => props.onDblClick?.()}
    />
  );
}
