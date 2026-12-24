import { runElfProbe } from './elf-probe.mjs';
import { probeSimd } from './simd-probe.mjs';
try {
  self.postMessage({ ok: true, ...runElfProbe(), simd:await probeSimd() });
} catch (error) {
  self.postMessage({ ok: false, error: error.message });
}
