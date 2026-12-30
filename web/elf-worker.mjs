import { runElfProbe } from './elf-probe.mjs';
import { probeSimd } from './simd-probe.mjs';
import { coherenceProbe } from './coherence.mjs';
try {
  self.postMessage({ ok: true, ...runElfProbe(), simd:await probeSimd(), coherence:await coherenceProbe() });
} catch (error) {
  self.postMessage({ ok: false, error: error.message });
}
