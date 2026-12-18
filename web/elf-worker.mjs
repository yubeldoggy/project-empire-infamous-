import { runElfProbe } from './elf-probe.mjs';
try {
  self.postMessage({ ok: true, ...runElfProbe() });
} catch (error) {
  self.postMessage({ ok: false, error: error.message });
}
