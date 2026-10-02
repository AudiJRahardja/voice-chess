// Runs on the audio thread: forwards every block of microphone samples to the page.
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) this.port.postMessage(channel.slice());
    return true;
  }
}

registerProcessor('voice-chess-capture', CaptureProcessor);
