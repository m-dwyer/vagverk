import { TableVoice, type VoiceMessage } from './table-voice.ts';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const REPORTS_PER_SECOND = 30;

class TableProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'frequency',
        defaultValue: 440,
        minValue: 0,
        maxValue: 24000,
        automationRate: 'k-rate',
      },
      { name: 'position', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  private readonly voice = new TableVoice(sampleRate);
  private active = false;
  private unreported = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<VoiceMessage>) => {
      const message = event.data;
      switch (message.type) {
        case 'table':
          this.voice.setTable(message);
          break;
        case 'scan':
          this.voice.setScan(message.rate);
          break;
        case 'smooth':
          this.voice.setSmooth(message.on);
          break;
        case 'seek':
          this.voice.seek();
          break;
        case 'active':
          if (message.on && !this.active) this.voice.settle();
          this.active = message.on;
          break;
      }
    };
  }

  process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>,
  ): boolean {
    const output = outputs[0]?.[0];
    if (!this.active || !output) return true;
    this.voice.render(output, parameters.frequency![0]!, parameters.position![0]!);
    this.unreported += output.length;
    if (this.unreported >= sampleRate / REPORTS_PER_SECOND) {
      this.unreported = 0;
      this.port.postMessage({ position: this.voice.position });
    }
    return true;
  }
}

registerProcessor('vagverk-table', TableProcessor);
